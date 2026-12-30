"""Standalone GrievanceGuard privacy lab. Run python tee_demo.py with FastAPI,
uvicorn and cryptography installed. Synthetic examples only. No hardware TEE.
The host controls the public key and page, and can inspect worker memory.
No caller authentication, replay protection or integration with live grievances.
"""
import base64, json, multiprocessing as mp, os, threading, webbrowser
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.responses import HTMLResponse, JSONResponse
from starlette.middleware.trustedhost import TrustedHostMiddleware

URL = "http://127.0.0.1:8765"


def worker(pipe):
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import padding, rsa
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    scheme = padding.OAEP(mgf=padding.MGF1(hashes.SHA256()),
                          algorithm=hashes.SHA256(), label=None)
    pub = key.public_key().public_bytes(serialization.Encoding.DER,
                                       serialization.PublicFormat.SubjectPublicKeyInfo)
    pipe.send(base64.b64encode(pub).decode())
    while True:
        try:
            packet = pipe.recv_bytes()
        except EOFError:
            return
        try:
            case = json.loads(key.decrypt(packet, scheme))
            if not isinstance(case, dict) or case.get("category") != "C017":
                raise ValueError
            if not all(isinstance(case.get(k), str) and case[k].strip()
                       for k in ("name", "contact", "report")):
                raise ValueError
            # Fixed protected example. No caller-controlled free text returned.
            pipe.send({"category": "C017", "identity_hidden": True,
                       "human_review_required": True, "auto_close": False})
        except (TypeError, ValueError, RecursionError):
            pipe.send(None)


@asynccontextmanager
async def lifespan(app):
    ctx = mp.get_context("spawn")
    channel, child = ctx.Pipe()
    proc = ctx.Process(target=worker, args=(child,), daemon=True)
    proc.start()
    child.close()
    try:
        if not channel.poll(10):
            raise RuntimeError("Worker startup failed")
        app.state.info = dict(key=channel.recv(), gateway=os.getpid(), worker=proc.pid)
        app.state.channel = channel
        yield
    finally:
        channel.close()
        proc.join(1)
        if proc.is_alive():
            proc.terminate()
            proc.join()


app = FastAPI(lifespan=lifespan, openapi_url=None)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1"])


@app.get("/")
def page():
    return HTMLResponse(PAGE, headers={"Cache-Control": "no-store",
        "Content-Security-Policy": "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'"})


@app.get("/key")
def public_key():
    return JSONResponse(app.state.info, headers={"Cache-Control":"no-store"})


@app.post("/screen")
async def screen(request: Request):
    if request.headers.get("origin") != URL:
        return JSONResponse({"error":"Local demo only"}, 403)
    if (request.headers.get("content-type") != "application/octet-stream"
            or request.headers.get("content-length") != "256"
            or "transfer-encoding" in request.headers):
        return JSONResponse({"error":"Expected 256 encrypted bytes"}, 400)
    packet = await request.body()
    if len(packet) != 256:
        return JSONResponse({"error":"Invalid size"}, 400)
    # Single-process demo. Serialize the bounded exchange so replies cannot cross.
    pipe = app.state.channel
    try:
        pipe.send_bytes(packet)
        if not pipe.poll(2):
            pipe.close()
            raise TimeoutError
        result = pipe.recv()
    except (OSError, EOFError):
        return JSONResponse({"error":"Worker unavailable. Restart demo."}, 503)
    status = 200 if result else 400
    print("Gateway | 256 bytes | HTTP", status, flush=True)
    return JSONResponse(result or {"error":"Packet rejected. No decision returned."}, status)


PAGE = """<!doctype html><html lang=en><meta charset=utf-8>
<meta name=viewport content="width=device-width, initial-scale=1">
<title>GrievanceGuard | Privacy lab</title>
<style>
*{box-sizing:border-box}body{margin:auto;max-width:1080px;padding:4vw;background:#f3f6f4;color:#131814;font:17px/1.5 system-ui}
header{display:flex;justify-content:space-between;flex-wrap:wrap;color:#123d24}
h1{font: bold clamp(30px,5vw,48px) Georgia;margin:30px 0 12px}
strong{color:#904608}section{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr));gap:12px}
article{background:white;border:1px solid #c9d6ce;padding:18px;border-radius:8px;min-width:0}
h2{font-size:18px;margin-top:0}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:15px/1.55 monospace}
button{font:inherit;padding:12px 18px;margin:12px 6px 20px 0;border:1px solid #123d24;border-radius:5px;color:#123d24;background:white;cursor:pointer}
#send{background:#166534;color:white}button:disabled{opacity:.5}#state{font-weight:bold;color:#123d24}
</style>
<header><b>GrievanceGuard / Privacy lab</b><strong>Software demo · No hardware attestation</strong></header>
<h1>What reaches the server?</h1>
Synthetic C017 case · Separate Python worker · No database writes
<div><button id=send disabled>1. Encrypt and send</button>
<button id=change disabled>2. Flip one bit and resend</button>
<button onclick="location.reload()">Reset</button></div>
<section><article><h2>Citizen browser</h2><pre id=plain></pre></article>
<article><h2>FastAPI request</h2><pre id=wire>Waiting for encrypted bytes</pre></article>
<article><h2>Worker response</h2><pre id=out>Waiting for submission</pre></article></section>
<p id=state role=status>Starting…</p><p id=pids></p>
<small>Encryption happens in your browser. The worker decrypts and applies a fixed review rule.
The host can inspect the worker or replace the key. This demo cannot prove hardware isolation.</small>
<script>
const el=id=>document.getElementById(id), sample={category:'C017',name:'Demo Citizen',contact:'demo@example.invalid',report:'Private safety concern near a bus stop.'};
el('plain').textContent=JSON.stringify(sample,null,2);
let key,packet;
function fail(){el('state').textContent='Connection failed. Restart the demo and refresh.'}
async function start(){
 const meta=await (await fetch('/key')).json();
 key=await crypto.subtle.importKey('spki',Uint8Array.from(atob(meta.key),c=>c.charCodeAt(0)),{name:'RSA-OAEP',hash:'SHA-256'},false,['encrypt']);
 el('pids').textContent='Gateway PID '+meta.gateway+'   /   Worker PID '+meta.worker;
 el('send').disabled=false;el('state').textContent='Ready. Send the sample to begin.';
}
async function run(change){
 el('send').disabled=el('change').disabled=true;
 el('out').textContent='Processing…';
 if(!change)packet=new Uint8Array(await crypto.subtle.encrypt({name:'RSA-OAEP'},key,new TextEncoder().encode(JSON.stringify(sample))));
 const bytes=packet.slice();if(change)bytes[0]^=1;
 el('wire').textContent='256 bytes · hex preview\\n'+Array.from(bytes.slice(0,56),x=>x.toString(16).padStart(2,'0')).join(' ')+' …';
 const resp=await fetch('/screen',{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:bytes});
 el('out').textContent=JSON.stringify(await resp.json(),null,2);
 el('state').textContent='HTTP '+resp.status+' · '+(resp.ok?'Review required. No identity returned.':change&&resp.status===400?'Modified packet rejected.':'Request failed.');
 el('send').disabled=false;el('change').disabled=false;
}
el('send').onclick=()=>run(false).catch(fail);
el('change').onclick=()=>run(true).catch(fail);
start().catch(fail);
</script></html>"""

if __name__ == "__main__":
    import uvicorn
    print(URL, flush=True)
    uvicorn.run(app, host="127.0.0.1", port=8765, access_log=False)
