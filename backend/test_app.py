import os
os.environ['DATABASE_FILE']='test_briefready.db'
from fastapi.testclient import TestClient
from app import app, extract

client=TestClient(app)
def test_evidence_has_exact_quote_and_position():
 r=extract('Need a website for our clinic before opening next month.')
 f=next(x for x in r.fields if x.name=='Project')
 assert f.status=='EVIDENCED' and f.quote and f.position
 assert r.score<100
def test_missing_budget_is_flagged():
 r=extract('Need a website for a clinic')
 assert next(x for x in r.fields if x.name=='Budget').status=='MISSING'
def test_scope_change_classification():
 r=client.post('/api/scope-check',json={'message':'Also add login and payment gateway','clauses':['Appointment requests only']})
 assert r.status_code==200 and r.json()['classification']=='SCOPE_CHANGE'
 assert r.json()['related_clause']=='Appointment requests only'
def test_size_limit():
 r=client.post('/api/analyze',json={'text':'x'*15001})
 assert r.status_code==422
