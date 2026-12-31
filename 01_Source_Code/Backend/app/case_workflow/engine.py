"""Domain rules for one grievance. Caller authorizes actors and persists the returned snapshot."""
from datetime import datetime
from graphlib import TopologicalSorter
from typing import Literal

from pydantic import AwareDatetime, BaseModel, Field, model_validator


class Transfer(BaseModel):
    source: str
    requested: str
    assigned: str
    actor: str
    at: AwareDatetime
    progress: int
    loop: bool


class Task(BaseModel):
    owner: str = Field(min_length=1)
    deadline: AwareDatetime
    depends_on: list[str] = Field(default_factory=list)
    required: bool = True
    state: Literal["open", "review", "done"] = "open"
    progress: int = 0
    transfers: list[Transfer] = Field(default_factory=list)


class Workflow(BaseModel):
    grievance_id: str = Field(min_length=1)
    tasks: dict[str, Task] = Field(min_length=1)

    @model_validator(mode="after")
    def validate_graph(self):
        order = TopologicalSorter({k: t.depends_on for k, t in self.tasks.items()})
        for key in order.static_order():
            if key not in self.tasks:
                raise ValueError("Missing prerequisite")
            if self.tasks[key].state == "done" and self.blockers(key):
                raise ValueError("Completed task has unfinished prerequisites")
        return self

    def blockers(self, key: str) -> list[str]:
        return [k for k in self.tasks[key].depends_on if self.tasks[k].state != "done"]

    def status(self, key: str) -> str:
        state = self.tasks[key].state
        return "blocked" if state == "open" and self.blockers(key) else state

    def required_complete(self) -> bool:
        return all(t.state == "done" for t in self.tasks.values() if t.required)

    def impact(self, key: str) -> dict[str, list[str]]:
        """Preview direct effects without advancing any milestones."""
        ready, waiting = [], []
        if self.status(key) == "open":
            for name in self.tasks:
                blockers = set(self.blockers(name))
                if key in blockers and self.status(name) == "blocked":
                    (ready if blockers == {key} else waiting).append(name)
        return {"unlocks": ready, "still_waiting": waiting}

    def advance(self, key: str, actor: str, *, complete: bool = False):
        """Call only for a verified milestone, never for a comment or transfer."""
        if self.status(key) != "open" or self.tasks[key].owner != actor:
            raise ValueError("Task cannot advance")
        result = self.model_copy(deep=True)
        result.tasks[key].progress += 1
        if complete:
            result.tasks[key].state = "done"
        return result

    def transfer(self, key: str, actor: str, target: str, senior: str, at: datetime):
        result = self.model_copy(deep=True)
        task = result.tasks[key]
        if (task.state != "open" or task.owner != actor or target == actor
                or not target.strip() or not senior.strip()):
            raise ValueError("Transfer unavailable")
        loop = any(h.progress == task.progress and h.source == target for h in task.transfers)
        assigned = senior if loop else target
        task.transfers.append(Transfer(source=actor, requested=target, assigned=assigned,
                                       actor=actor, at=at, progress=task.progress, loop=loop))
        task.owner = assigned
        if loop:
            task.state = "review"
        return result
