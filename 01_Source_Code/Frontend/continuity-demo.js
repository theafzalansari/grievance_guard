import {loadReport,saveDraft,enqueue,retry,clearReport} from './src/continuity/recovery'
const $ = id => document.getElementById(id)
const user = 'demo-only'
const ledger = () => JSON.parse(localStorage.getItem('demoLedger') || '{}')
const draft = () => ({description:$('report').value,answers_json:{access_blocked:true},evidenceImageFiles:[]})
const api = {
  reconcile: async (_,key) => ledger()[key] || 'absent',
  policy: async () => ({version:'V4',department_id:'D021',missing_fields:[],invalid_fields:[]}),
  submit: async (_,request) => {
    const receipt = {grievance_id:'GG-DEMO-001'}
    localStorage.setItem('demoLedger', JSON.stringify({...ledger(),[request.key]:receipt}))
    if (lose) throw Error('Simulated lost response')
    return receipt
  }
}
let lose = false
async function show(message){
  const saved = await loadReport(user)
  const count = Object.keys(ledger()).length
  const blocked = !!saved?.pending || count > 0
  $('queue').disabled = $('lost').disabled = $('report').disabled = blocked
  $('result').textContent = [message, saved?.pending ? 'Pending · '+saved.pending.key.slice(0,8) : count ? 'Confirmed · GG-DEMO-001' : 'Ready for a sample report', 'Saved cases · '+count].join('\n')
}
$('report').oninput = async () => {await saveDraft(user,draft()); await show('Draft saved locally')}
async function queue(lost){
  await enqueue(user,draft(),{description:$('report').value,department_id:'D021'},'V4',false)
  if(lost){
    lose=true
    try{await retry(user,api)}catch(e){if(e.message!=='Simulated lost response')throw e}finally{lose=false}
  }
  await show(lost?'Response lost after server save':'Offline · waiting to reconnect')
}
$('queue').onclick=()=>queue(false)
$('lost').onclick=()=>queue(true)
$('connect').onclick=async()=>{await retry(user,api);await show('Connection checked')}
$('reload').onclick=()=>location.reload()
$('reset').onclick=async()=>{await clearReport(user);localStorage.removeItem('demoLedger');location.reload()}
const saved=await loadReport(user)
if(saved)$('report').value=saved.draft.description
await show(saved?'Restored from this device':'Local simulation')
const scenarios=JSON.parse($('clock-data').textContent)
let step=0
function draw(mode,index){
  step=index
  $('silent').disabled=index>0
  $('next').disabled=mode==='silence'||index===3
  $('next').textContent=['Dispute +1h','Miss supervisor +12h','Miss senior +6h','Human intervention'][index]
  $('timeline').replaceChildren(...scenarios[mode].slice(0,index+1).reverse().map(row=>{
    const card=document.createElement('article')
    card.innerHTML='<b>HOUR '+row.hour+' · '+row.owner+'</b><br>'+row.reason.replaceAll('_',' ')+' · '+row.status.replaceAll('_',' ')+'<br>Deadline '+row.due.slice(0,16)+' UTC'+(row.attention?'<br><strong>Human attention required</strong>':'')+(row.notices.length?'<br>Mock notices · '+row.notices.join(', '):'')
    return card
  }))
}
$('next').onclick=()=>draw('dispute',step+1)
$('silent').onclick=()=>draw('silence',1)
$('restart').onclick=()=>draw('dispute',0)
draw('dispute',0)
