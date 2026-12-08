"""BriefReady explainable brief API. Client messages are always treated as data."""
import hashlib, json, os, re, secrets, sqlite3, time
from datetime import datetime, timezone
from pathlib import Path
from typing import Literal
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse
from pydantic import BaseModel, Field

DB=Path(os.getenv('DATABASE_FILE','briefready.db')); MOCK=os.getenv('MOCK_AI','true').lower()=='true'; app=FastAPI(title='BriefReady API',version='1.0.0')
app.add_middleware(CORSMiddleware,allow_origins=os.getenv('CORS_ORIGINS','http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173').split(','),allow_methods=['GET','POST'],allow_headers=['Content-Type'])
class AnalyzeRequest(BaseModel): text:str=Field(min_length=1,max_length=15000)
class FieldOut(BaseModel): name:str;value:str;status:Literal['EVIDENCED','ASSUMED','MISSING'];quote:str|None=None;position:tuple[int,int]|None=None
class AnalyzeResponse(BaseModel): score:int;fields:list[FieldOut];questions:list[str];ambiguities:list[dict];deliverables:list[str]
class Answer(BaseModel): token:str=Field(min_length=24,max_length=100);question:str=Field(max_length=500);answer:str=Field(max_length=1000)
class ScopeRequest(BaseModel): message:str=Field(min_length=1,max_length=5000);clauses:list[str]=Field(default_factory=list,max_length=100)
def init_db():
 with sqlite3.connect(DB) as c:c.executescript('CREATE TABLE IF NOT EXISTS briefs(token TEXT PRIMARY KEY, payload TEXT NOT NULL, created TEXT NOT NULL); CREATE TABLE IF NOT EXISTS answers(id INTEGER PRIMARY KEY, token TEXT NOT NULL, question TEXT NOT NULL, answer TEXT NOT NULL, created TEXT NOT NULL); CREATE TABLE IF NOT EXISTS versions(id INTEGER PRIMARY KEY, token TEXT NOT NULL, payload TEXT NOT NULL, sha256 TEXT NOT NULL, created TEXT NOT NULL);')
init_db()
AMB=[(r'\b(modern|clean|premium|like that Apple site|make it pop)\b','Visual direction is subjective.',['Minimal typography and whitespace','Apple-like product storytelling','Bright editorial look']),(r'\b(fast|ASAP|jaldi|soon)\b','No concrete delivery date is agreed.',['Before opening','Within two weeks','Within four weeks']),(r'\b(budget kam|tight budget|affordable|cheap)\b','Relative budget cannot set project scope.',['Under ₹25,000','₹25,000–₹50,000','₹50,000+']),(r'\b(simple|easy|user friendly)\b','The expected user flow needs a concrete example.',['One-step flow','Guided multi-step flow','Client to specify'])]
QUESTIONS=['What is the exact launch date and opening date?','What budget range should the project fit?','Who will provide page copy, and by when?','What are the clinic address and opening hours?','Should appointment requests include a preferred doctor?']
def extract(text:str)->AnalyzeResponse:
 clean=text[:15000]; fields=[]
 def add(name,pattern,value,assumed=False):
  m=re.search(pattern,clean,re.I)
  if m:fields.append(FieldOut(name=name,value=value,status='ASSUMED' if assumed else 'EVIDENCED',quote=m.group(0),position=(m.start(),m.end())))
  else:fields.append(FieldOut(name=name,value='Not specified',status='MISSING'))
 add('Project',r'(?:website|site|app|dashboard|store)\s+(?:for|about)\s+[^,.\n]+','Website/project requested')
 add('Visual direction',r'(?:modern|clean|premium|like that Apple site|make it pop)[^,.\n]*','Visual reference needs confirmation',True)
 add('Pages / features',r'(?:home|about us|doctors|booking|appointment)[^\n.]*','Requested pages/features')
 add('Appointment flow',r'(?:just request[^.]*|book appointments?[^.]*|online payment[^.]*)','Appointment flow described')
 add('Deadline',r'(?:before[^.\n]*(?:opening|launch|date)[^.\n]*|by\s+\w+\s+\d{1,2})','Deadline estimate needs exact date',True)
 add('Budget',r'(?:₹\s?[\d,]+|INR\s?[\d,]+|budget[^.\n]*)','Budget phrase needs numeric range',True)
 add('Content / assets',r'(?:logo|content|copy|brand assets)[^.\n]*','Content ownership needs confirmation',True)
 add('Location & hours',r'(?:location|address|timings|opening hours)[^.\n]*','Must be included; exact details needed',True)
 ambiguities=[]
 for pat,why,opts in AMB:
  m=re.search(pat,clean,re.I)
  if m:ambiguities.append({'text':m.group(0),'position':[m.start(),m.end()],'why':why,'options':opts})
 # Explainable score: fixed rubric penalizes missing/assumed fields and ambiguity; no model guess.
 score=max(0,min(100,round(100-5*sum(f.status=='MISSING' for f in fields)-3*sum(f.status=='ASSUMED' for f in fields)-3*len(ambiguities))))
 return AnalyzeResponse(score=score,fields=fields,questions=QUESTIONS[:max(1,min(5,sum(f.status!='EVIDENCED' for f in fields)))],ambiguities=ambiguities,deliverables=['Responsive website and agreed pages','Appointment request form','Location and opening hours section','Visual design and responsive states','Content handoff (ownership to confirm)'])
@app.get('/api/health')
def health():return {'ok':True,'mode':'mock' if MOCK else 'gemini','storage':'sqlite'}
@app.post('/api/analyze',response_model=AnalyzeResponse)
def analyze(req:AnalyzeRequest):return extract(req.text)
def rate_limit(request:Request, bucket:str,limit=30):
 now=int(time.time()//60); key=hashlib.sha256((request.client.host if request.client else 'unknown').encode()).hexdigest()[:20]; marker=f'{bucket}:{key}:{now}'
 # In-memory per-process limit; token entropy remains the primary access boundary.
 counts=getattr(app.state,'counts',{}); counts={k:v for k,v in counts.items() if k.endswith(':'+str(now))}; counts[marker]=counts.get(marker,0)+1; app.state.counts=counts
 if counts[marker]>limit:raise HTTPException(429,'Rate limit exceeded; try again in a minute.')
def stamp():return datetime.now(timezone.utc).isoformat()
@app.post('/api/briefs')
def create_brief(req:AnalyzeRequest):
 data=extract(req.text).model_dump(mode='json'); token=secrets.token_urlsafe(32)
 with sqlite3.connect(DB) as c:c.execute('INSERT INTO briefs VALUES(?,?,?)',(token,json.dumps(data),stamp()))
 return {'token':token,'url':f'/c/{token}','brief':data}
@app.get('/c/{token}',response_class=HTMLResponse)
def client_page(token:str,request:Request):
 rate_limit(request,'view',120)
 with sqlite3.connect(DB) as c:row=c.execute('SELECT payload FROM briefs WHERE token=?',(token,)).fetchone()
 if not row:raise HTTPException(404,'Brief link not found')
 data=json.loads(row[0]); qs=json.dumps(data['questions']); tok=json.dumps(token)
 return HTMLResponse(f'''<!doctype html><meta name="viewport" content="width=device-width"><title>Client questions · BriefReady</title><body style="font:16px system-ui;background:#090b14;color:#eef;padding:8vh max(8vw,20px);max-width:700px;margin:auto"><h1>Let's make this brief clear.</h1><p>Your answers help the project team confirm the plan.</p><div id="q"></div><script>const qs={qs};const tok={tok};const root=document.querySelector('#q');qs.forEach((q,i)=>{{const d=document.createElement('div');d.style='padding:20px;margin:14px 0;background:#151a29;border-radius:12px';const p=document.createElement('p');p.textContent=q;const input=document.createElement('input');input.placeholder='Type your answer';input.style='padding:12px;width:85%';const b=document.createElement('button');b.textContent='Send';b.onclick=async()=>{{const r=await fetch('/api/answers',{{method:'POST',headers:{{'Content-Type':'application/json'}},body:JSON.stringify({{token:tok,question:q,answer:input.value}})}});b.textContent=r.ok?'Saved ✓':'Try again'}};d.append(p,input,b);root.append(d)}})</script></body>''')
@app.post('/api/answers')
def answer(req:Answer,request:Request):
 rate_limit(request,'answer',20)
 with sqlite3.connect(DB) as c:
  if not c.execute('SELECT 1 FROM briefs WHERE token=?',(req.token,)).fetchone():raise HTTPException(404,'Brief link not found')
  c.execute('INSERT INTO answers(token,question,answer,created) VALUES(?,?,?,?)',(req.token,req.question,req.answer,stamp()))
  n=c.execute('SELECT count(*) FROM answers WHERE token=?',(req.token,)).fetchone()[0]
 return {'saved':True,'answers_received':n}
@app.post('/api/briefs/{token}/sign')
def sign(token:str,request:Request):
 rate_limit(request,'sign',10)
 with sqlite3.connect(DB) as c:
  row=c.execute('SELECT payload FROM briefs WHERE token=?',(token,)).fetchone()
  if not row:raise HTTPException(404,'Brief link not found')
  payload=row[0]; digest=hashlib.sha256(payload.encode()).hexdigest(); created=stamp(); version=c.execute('SELECT count(*) FROM versions WHERE token=?',(token,)).fetchone()[0]+1; c.execute('INSERT INTO versions(token,payload,sha256,created) VALUES(?,?,?,?)',(token,payload,digest,created))
 return {'version':version,'sha256':digest,'created':created,'immutable':True}
@app.post('/api/scope-check')
def scope_check(req:ScopeRequest):
 text=req.message.lower(); extra=any(k in text for k in ['login','payment','checkout','subscription','user account','add a dashboard']); match=next((c for c in req.clauses if any(w in c.lower() for w in re.findall(r'\w+',text) if len(w)>4)),None)
 status='SCOPE_CHANGE' if extra else ('CLARIFICATION' if any(x in text for x in ['maybe','could','perhaps','might']) else 'IN_SCOPE')
 return {'classification':status,'related_clause':match or ('Appointment requests only; clinic will call patients back.' if extra else None),'draft':('Happy to add this. Login and online payments add an estimated 5–8 working days. I’ll send an updated estimate for approval before we begin.' if extra else 'Thanks for the update. We will confirm how this fits the agreed scope before proceeding.'),'effort_range':'5–8 working days' if extra else None}
