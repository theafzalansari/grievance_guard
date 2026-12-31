"""Standalone GrievanceGuard privacy lab. Run python gg_privacy.py with FastAPI,
uvicorn and cryptography installed. Synthetic examples only. No hardware TEE.
The host controls the public key and page, and can inspect worker memory.
No caller authentication, replay protection or integration with live grievances.
"""
import base64, json, multiprocessing as mp, os, threading, hashlib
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
    return JSONResponse(result or {"error":"Packet rejected. No decision returned."}, status, headers={"X-Packet-SHA256": hashlib.sha256(packet).hexdigest()})


PAGE = r"""<!doctype html><html lang=en><meta charset=utf-8>
<meta name=viewport content="width=device-width, initial-scale=1"><title>GrievanceGuard | Protected intake</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f3f6f4;color:#15251c;font:16px/1.5 system-ui}
header{background:#123d24;color:white;border-bottom:3px solid #e88732}
nav,main{width:min(1120px,92%);margin:auto}nav,.row{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
nav{padding:17px 0}b{display:flex;gap:10px;align-items:center;font-size:21px}
main{padding:30px 0}h1{font: bold clamp(30px,4vw,42px) Georgia;margin:4px 0 20px}
small{font-size:13px;letter-spacing:1.5px;font-weight:700;color:#42614e}
section{display:grid;grid-template-columns:1fr 1fr;gap:18px}
article,details{border:1px solid #d3ded6;background:white;border-radius:8px;padding:22px;min-width:0}
h2{font-size:20px;margin:0 0 16px}p{color:#48594f}select,button{font:inherit;border:1px solid #97a99d;border-radius:5px;padding:11px;max-width:100%;color:#123d24;background:white}
select{width:100%}button,summary{cursor:pointer;font-weight:600}#send{background:#1f7139;color:white;border-color:#1f7139}
button:disabled{opacity:.55;cursor:default}#verdict{padding:14px;background:#edf3ef;border-left:4px solid #71947d;font-weight:650}
#verdict.bad{background:#fff2eb;border-color:#ac4522;color:#853012}
.line{display:flex;justify-content:space-between;gap:12px;border-bottom:1px solid #e4ebe6;padding:11px 0}
strong{color:#185f35;text-align:right}details,article.log{margin-top:16px}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#eff4f1;padding:12px}
#log{overflow:auto;max-height:190px}#log div{padding:9px 0;border-top:1px solid #dee5df;font-variant-numeric:tabular-nums}
@media(max-width:760px){section{grid-template-columns:1fr}article{padding:16px}}
</style>
<header><nav><b><svg width=28 height=32 viewBox="0 0 28 32" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2L26 7V15Q26 24 14 30Q2 24 2 15V7Z M8 15L12 19L20 11"/></svg>GrievanceGuard</b>TEE architecture simulation · No hardware attestation</nav></header>
<main><small>PRIVACY &nbsp; / &nbsp; CITIZEN SERVICES</small>
<div class=row><h1>Protected grievance intake</h1><span>Local session · Synthetic records</span></div>
<section><article><h2>Citizen submission</h2>
<label for=case>C017 · Personal safety concern</label>
<select id=case><option>Bus stand · Nanded</option><option>Market entrance · Hadgaon</option></select>
<p id=report></p><div class=line>Citizen<strong id=name></strong></div><div class=line>Contact<strong id=contact></strong></div>
<p class=row><button id=send disabled>Encrypt & submit →</button><button id=change disabled>Test altered packet</button></p>
</article><article><h2>Officer view</h2><div id=verdict role=status>Connecting to worker…</div>
<div id=fields></div><p id=note>Only the worker’s decision will appear here.</p>
</article></section>
<article class=log><div class=row><h2>Request history</h2><button onclick="location.reload()">Reset session</button></div>
<div id=log>Waiting for the first submission.</div></article>
<details><summary>Inspect encrypted request and worker response</summary>
<p id=pids></p><pre id=proof>No request yet</pre>
<p>The browser encrypts with RSA-OAEP. A separate Python process decrypts and applies a fixed C017 rule. The server reports a digest of the received bytes. Matching digests do not authenticate the sender.</p></details>
<p>Software simulation only. The host can inspect worker memory or replace the key. No live case is created.</p></main>
<script>
const $=id=>document.getElementById(id), cases=[
{category:'C017',name:'Citizen A',contact:'a@example.invalid',report:'The waiting area near Nanded bus stand feels unsafe after dark. Please arrange a safety review.'},
{category:'C017',name:'Citizen B',contact:'b@example.invalid',report:'I need a confidential safety review at the Hadgaon market entrance.'}];
let key,packet,item,n=0;
function clearResult(msg,bad=false){
 $('verdict').textContent=msg;$('verdict').className=bad?'bad':'';
 $('fields').replaceChildren();$('note').textContent='No decision released.'}
function selectCase(){
 item=cases[$('case').selectedIndex];packet=null;$('change').disabled=true;
 for(const k of ['report','name','contact'])$(k).textContent=item[k];
 $('proof').textContent='No request yet';clearResult('Awaiting encrypted submission')}
$('case').onchange=selectCase;selectCase();
async function start(){
 const m=await(await fetch('/key')).json();
 key=await crypto.subtle.importKey('spki',Uint8Array.from(atob(m.key),c=>c.charCodeAt(0)),{name:'RSA-OAEP',hash:'SHA-256'},false,['encrypt']);
 $('pids').textContent='FastAPI gateway PID '+m.gateway+'   /   Worker PID '+m.worker;
 $('send').disabled=false}
const hex=a=>Array.from(a,x=>x.toString(16).padStart(2,'0')).join('');
async function run(alter){
 for(const k of ['send','change','case'])$(k).disabled=true;
 clearResult('Processing…');$('proof').textContent='Pending';
 try{
 if(!alter)packet=new Uint8Array(await crypto.subtle.encrypt({name:'RSA-OAEP'},key,new TextEncoder().encode(JSON.stringify(item))));
 const bytes=packet.slice();if(alter)bytes[0]^=1;
 const digest=hex(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)));
 const r=await fetch('/screen',{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:bytes});
 const data=await r.json(),received=r.headers.get('X-Packet-SHA256');
 $('proof').textContent='Request preview (first 32 bytes)\n'+hex(bytes.slice(0,32))+'\nBrowser SHA-256\n'+digest+'\nGateway SHA-256\n'+received+'\nResponse\n'+JSON.stringify(data,null,2);
 if(r.ok){
 clearResult(data.human_review_required?'Human review required':'Review not requested');
 for(const [label,value] of [['Category',data.category],['Identity',data.identity_hidden?'Withheld':'Check response'],['Automatic closure',data.auto_close?'Allowed':'Blocked']]){
 const line=document.createElement('div');line.className='line';line.textContent=label;
 const v=document.createElement('strong');v.textContent=value;line.append(v);$('fields').append(line)}
 $('note').textContent='The response excludes the citizen’s name, contact and report.'}
 else clearResult(data.error||'Request failed',true);
 if(!n++)$('log').replaceChildren();
 const row=document.createElement('div');
 row.textContent=[new Date().toLocaleTimeString(),alter?'One bit changed':'Original submission','HTTP '+r.status,bytes.length+' bytes',received===digest?'Gateway digest matched':'Digest unverified',digest.slice(0,12)].join('   ·   ');
 $('log').prepend(row)
 }catch{clearResult('Connection error. Restart the demo and refresh.',true)}
 finally{$('send').disabled=$('case').disabled=false;$('change').disabled=!packet}}
$('send').onclick=()=>run(false);$('change').onclick=()=>run(true);
start().catch(()=>clearResult('Worker unavailable. Refresh to retry.',true))
</script></html>"""
if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=8765, access_log=False)
