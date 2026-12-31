# Run GrievanceGuard

Use Python 3.12, Node.js 22 with npm and Git. The local verification run used Python 3.14 and Node.js 24. CI targets 3.12 and 22. Run commands from the repository root unless a step changes folders.

## 1. Install the project

```sh
git clone https://github.com/theafzalansari/team_resolve_x.git
cd team_resolve_x
python -m venv .venv
```

Activate with `.\.venv\Scripts\Activate.ps1` in PowerShell or `source .venv/bin/activate` on macOS or Linux. Use `python3` for the initial command if needed.

```sh
python -m pip install -r 06_Setup_Instructions/Requirements.txt
npm --prefix 01_Source_Code/Frontend ci
```

## 2. Verify without external accounts

```sh
python 01_Source_Code/Other_Files/verify.py --extensions
python 01_Source_Code/Other_Files/verify.py
npm --prefix 01_Source_Code/Frontend test
npm --prefix 01_Source_Code/Frontend run build
```

The runner loads the included policy lab into a temporary directory, ignores local dotenv files and selects synthetic settings. It accepts pytest arguments such as `-k recurrence`. Running bare pytest bypasses this setup and may skip fixture-dependent tests. For an interactive offline simulation, see the [continuity demo](../03_Demo/README.md).

## 3. Configure the service

Start a disposable MongoDB **replica set** or use a transaction-capable MongoDB Atlas cluster. A standalone database cannot commit live policy activations. Copy `.env.example` to `.env` in the root if you have no existing configuration. Set the connection URI, database, two independent signing secrets and any provider keys using the [environment guide](Environment_Configuration.md).

## 4. Start the API

```sh
python -m uvicorn app.main:app --app-dir 01_Source_Code/Backend --host 127.0.0.1 --port 8000
```

Open [health](http://localhost:8000/health), [database readiness](http://localhost:8000/health/ready) and [interactive API documentation](http://localhost:8000/docs). A 503 readiness response means the database is unavailable. Check the URI, replica set and network access. Startup validates and upserts 30 categories, 20 departments and 800 synthetic history records.

## 5. Create demo accounts

In another activated terminal, run the following once. The optional flag sets the display name. Enter an email and password when prompted. An existing administrator is preserved.

```sh
cd 01_Source_Code/Backend
python -m app.cli.bootstrap_admin --name "Demo Administrator"
cd ../..
```

Use **Administrator → Account Management** to create an officer and department user. For escalation, provide a distinct active supervisor officer in the appropriate department or an unscoped officer, plus an active admin for senior review. For synthetic hotspots, optionally run `python -m app.cli.seed_gis_demo` from `01_Source_Code/Backend` against an isolated demo database.

## 6. Start the frontend

```sh
npm --prefix 01_Source_Code/Frontend run dev
```

Open [localhost:5173](http://localhost:5173). Register a synthetic citizen and complete the OTP step described in the environment guide. Use the same hostname for the API and frontend in browser URLs. If Vite selects a different port, adjust `CORS_ORIGINS` and `FRONTEND_BASE_URL` and restart the API.

Follow the [demo guide](../03_Demo/README.md) for the seven scenarios. Live integrations require separate configuration. The supplied presentation and screenshots can be viewed offline.
