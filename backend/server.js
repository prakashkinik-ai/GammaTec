const express = require('express');
const cors = require('cors');
const seed = require('./data/seed');

const app = express();
const PORT = process.env.PORT || 3000;

let students            = JSON.parse(JSON.stringify(seed.students));
let paymentPlans        = JSON.parse(JSON.stringify(seed.paymentPlans));
let orientationRegs     = JSON.parse(JSON.stringify(seed.orientationRegistrations));
let appointments        = JSON.parse(JSON.stringify(seed.appointments));
let documentChecklists  = JSON.parse(JSON.stringify(seed.documentChecklists));
let transferEquivalency = JSON.parse(JSON.stringify(seed.transferEquivalency));
let phoneHistory = [];
let callbacks    = [];
let ticketCounter = 8900;

const massGrantPlusPrograms = seed.massGrantPlusPrograms;
const advisors              = seed.advisors;

app.use(cors());
app.use(express.json());
app.use((req,res,next)=>{ console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`); next(); });

const findStudent  = id    => students.find(s => s.id === id);
const findByPhone  = phone => students.find(s => s.phone.replace(/\D/g,'') === phone.replace(/\D/g,''));
const newTicketId  = ()    => `TKT-${++ticketCounter}`;
const ts           = ()    => new Date().toISOString();
const notFound     = (res,msg) => res.status(404).json({ success:false, error:msg });

/* ── HEALTH & ROOT ─────────────────────────────────────── */
app.get('/health', (req,res) => res.json({ status:'ok', version:'2.1.0', uptime:Math.floor(process.uptime()), timestamp:ts(), records:students.length, tickets:students.filter(s=>s.ticket).length }));

app.get('/', (req,res) => res.json({
  name:'Gamma TC — ARIA API v2.1',
  base:'https://gamma-tc-backend-production.up.railway.app',
  endpoints:{
    '1_CALLER_LOOKUP':{
      byPhone: 'GET /customers?phone={phone}',
      byStudentId: 'GET /customers/{studentId}',
      byName: 'GET /customers?name={name}',
    },
    '2_TICKET_LOOKUP':{
      byStudentId: 'GET /tickets?studentId={id}',
      byPhone: 'GET /tickets?phone={phone}',
      byTicketId: 'GET /tickets/{ticketId}',
      byStatus: 'GET /tickets/status/{Open|In Progress|Resolved}',
      byType: 'GET /tickets/type/{type}',
      byPriority: 'GET /tickets/priority/{High|Medium|Low}',
    },
    '3_TICKET_CREATE_UPDATE':{
      create: 'POST /tickets  (full AI-captured context)',
      updateStatus: 'PATCH /tickets/{ticketId}/status',
    },
    '4_OTHER_FULFILLMENT':{
      updatePhone: 'PATCH /customers/{id}/phone',
      advisor: 'GET /customers/{id}/advisor',
      paymentPlan: 'GET /customers/{id}/payment-plan',
      documents: 'GET /customers/{id}/documents',
      massGrantPlus: 'GET /massgrant-plus/check/{program}',
      transferCredit: 'GET /transfer-equivalency?institution=X&course=Y',
      orientation: 'POST /orientation-registrations',
      appointment: 'POST /appointments',
      callback: 'POST /callbacks',
    },
  }
}));

/* ══════════════════════════════════════════════════════════
   1. CALLER LOOKUP
══════════════════════════════════════════════════════════ */

app.get('/customers', (req,res) => {
  const { name, phone, program, status } = req.query;
  let r = students;
  if (phone)   r = r.filter(s => s.phone.replace(/\D/g,'').includes(phone.replace(/\D/g,'')));
  if (name)    r = r.filter(s => s.name.toLowerCase().includes(name.toLowerCase()));
  if (program) r = r.filter(s => s.program.toLowerCase().includes(program.toLowerCase()));
  if (status)  r = r.filter(s => s.enrollmentStatus.toLowerCase() === status.toLowerCase());
  const enriched = r.map(s => ({ ...s, massGrantPlusEligible: massGrantPlusPrograms.some(p => p.toLowerCase() === s.program.toLowerCase()) }));
  res.json({ success:true, count:enriched.length, customers:enriched });
});

app.get('/customers/:id', (req,res) => {
  const s = findStudent(req.params.id);
  if (!s) return notFound(res, `Student ${req.params.id} not found`);
  res.json({ success:true, customer:{ ...s, massGrantPlusEligible: massGrantPlusPrograms.some(p => p.toLowerCase() === s.program.toLowerCase()) }});
});

app.patch('/customers/:id/phone', (req,res) => {
  const { phone } = req.body;
  if (!phone) return res.status(400).json({ success:false, error:'Body must include { "phone": "..." }' });
  const idx = students.findIndex(s => s.id === req.params.id);
  if (idx===-1) return notFound(res, `Student ${req.params.id} not found`);
  const old = students[idx].phone;
  students[idx].phone = phone;
  phoneHistory.push({ studentId:req.params.id, oldPhone:old, newPhone:phone, changedAt:ts() });
  res.json({ success:true, customerId:req.params.id, customerName:students[idx].name, previousPhone:old, newPhone:phone, updatedAt:ts() });
});

app.get('/customers/:id/advisor', (req,res) => {
  const s = findStudent(req.params.id);
  if (!s) return notFound(res, `Student ${req.params.id} not found`);
  res.json({ success:true, studentId:s.id, studentName:s.name, advisor:advisors[s.advisor] });
});

app.get('/customers/:id/payment-plan', (req,res) => {
  const s = findStudent(req.params.id);
  if (!s) return notFound(res, `Student ${req.params.id} not found`);
  const plan = paymentPlans.find(p => p.studentId === s.id);
  res.json({ success:true, studentId:s.id, studentName:s.name, hasPlan:!!plan, plan:plan||null });
});

app.get('/customers/:id/documents', (req,res) => {
  const s = findStudent(req.params.id);
  if (!s) return notFound(res, `Student ${req.params.id} not found`);
  const checklist = documentChecklists.find(d => d.studentId === s.id);
  if (!checklist) return res.json({ success:true, studentId:s.id, studentName:s.name, documents:[] });
  const missing = checklist.documents.filter(d => d.status !== 'Received');
  res.json({ success:true, studentId:s.id, studentName:s.name, allClear:missing.length===0, documents:checklist.documents, missingOrPending:missing });
});

app.get('/customers/:id/phone-history', (req,res) => {
  res.json({ success:true, studentId:req.params.id, history:phoneHistory.filter(h=>h.studentId===req.params.id) });
});

/* ══════════════════════════════════════════════════════════
   2. TICKET LOOKUP
══════════════════════════════════════════════════════════ */

app.get('/tickets', (req,res) => {
  const { studentId, phone, status, type, priority } = req.query;
  let matches = students;
  if (studentId) matches = matches.filter(s => s.id === studentId);
  if (phone)     matches = matches.filter(s => s.phone.replace(/\D/g,'').includes(phone.replace(/\D/g,'')));
  let tickets = matches.filter(s=>s.ticket).map(s=>({
    ...s.ticket, customerId:s.id, customerName:s.name,
    customerPhone:s.phone, customerEmail:s.email,
    customerProgram:s.program, advisor:s.advisor,
  }));
  if (status)   tickets = tickets.filter(t => t.status.toLowerCase().replace(' ','') === status.toLowerCase().replace(' ',''));
  if (type)     tickets = tickets.filter(t => t.type.toLowerCase().includes(type.toLowerCase()));
  if (priority) tickets = tickets.filter(t => t.priority.toLowerCase() === priority.toLowerCase());
  res.json({ success:true, count:tickets.length, tickets });
});

// MUST be before /tickets/:ticketId
app.get('/tickets/status/:status', (req,res) => {
  const valid = ['Open','In Progress','Resolved'];
  const norm = valid.find(v => v.toLowerCase().replace(' ','') === req.params.status.toLowerCase().replace(' ',''));
  if (!norm) return res.status(400).json({ success:false, error:`Use: ${valid.join(', ')}` });
  const tickets = students.filter(s=>s.ticket?.status===norm).map(s=>({
    ...s.ticket, customerId:s.id, customerName:s.name, customerPhone:s.phone, customerProgram:s.program,
  }));
  res.json({ success:true, status:norm, count:tickets.length, tickets });
});

app.get('/tickets/type/:type', (req,res) => {
  const type = req.params.type.replace(/-/g,' ');
  const tickets = students.filter(s=>s.ticket?.type.toLowerCase()===type.toLowerCase()).map(s=>({
    ...s.ticket, customerId:s.id, customerName:s.name, customerPhone:s.phone, customerProgram:s.program,
  }));
  res.json({ success:true, type, count:tickets.length, tickets });
});

app.get('/tickets/priority/:priority', (req,res) => {
  const tickets = students.filter(s=>s.ticket?.priority.toLowerCase()===req.params.priority.toLowerCase()).map(s=>({
    ...s.ticket, customerId:s.id, customerName:s.name, customerPhone:s.phone, customerProgram:s.program,
  }));
  res.json({ success:true, priority:req.params.priority, count:tickets.length, tickets });
});

app.get('/tickets/:ticketId', (req,res) => {
  const s = students.find(s => s.ticket?.id === req.params.ticketId);
  if (!s) return notFound(res, `Ticket ${req.params.ticketId} not found`);
  res.json({ success:true, ticket:{ ...s.ticket, customerId:s.id, customerName:s.name, customerPhone:s.phone, customerEmail:s.email, customerProgram:s.program, advisor:s.advisor }});
});

app.patch('/tickets/:ticketId/status', (req,res) => {
  const { status, notes, resolvedBy } = req.body;
  const valid = ['Open','In Progress','Resolved'];
  if (!status || !valid.includes(status)) return res.status(400).json({ success:false, error:`Status must be: ${valid.join(', ')}` });
  const s = students.find(s => s.ticket?.id === req.params.ticketId);
  if (!s) return notFound(res, `Ticket ${req.params.ticketId} not found`);
  const old = s.ticket.status;
  s.ticket.status = status;
  s.ticket.updatedAt = ts();
  if (resolvedBy) s.ticket.resolvedBy = resolvedBy;
  if (notes) s.ticket.notes += `\n[${ts()}] ${notes}`;
  res.json({ success:true, ticketId:req.params.ticketId, previousStatus:old, newStatus:status, updatedAt:s.ticket.updatedAt });
});

/* ══════════════════════════════════════════════════════════
   3. TICKET CREATION — FULL AI-CAPTURED CONTEXT
══════════════════════════════════════════════════════════ */
app.post('/tickets', (req,res) => {
  const {
    studentId, phone,
    type, subject, priority, issueDescription,
    aiCapturedContext, hardwareDetails,
    contactPreference, bestTimeToReach, campusLocation, urgency,
  } = req.body;

  // Resolve student by ID or phone
  let student = studentId ? findStudent(studentId) : phone ? findByPhone(phone) : null;
  if (!student) return notFound(res, studentId ? `Student ${studentId} not found` : `No student found with phone ${phone}`);
  if (!subject || !type) return res.status(400).json({ success:false, error:'type and subject are required' });

  const ticket = {
    id:               newTicketId(),
    type:             type || 'General Inquiry',
    status:           'Open',
    priority:         priority || 'Medium',
    created:          ts().split('T')[0],
    createdAt:        ts(),
    subject,
    issueDescription: issueDescription || '',

    // AI self-service layer context
    aiCapturedContext: {
      callerIntent:          aiCapturedContext?.callerIntent || type,
      selfServiceSteps:      aiCapturedContext?.selfServiceSteps || [],
      callDuration:          aiCapturedContext?.callDuration || null,
      resolutionAttempted:   aiCapturedContext?.resolutionAttempted || false,
      escalationReason:      aiCapturedContext?.escalationReason || null,
      conversationSummary:   aiCapturedContext?.conversationSummary || issueDescription,
    },

    // Hardware and technical details
    hardwareDetails: {
      deviceType:          hardwareDetails?.deviceType || null,
      operatingSystem:     hardwareDetails?.operatingSystem || null,
      browser:             hardwareDetails?.browser || null,
      networkType:         hardwareDetails?.networkType || null,
      softwareAffected:    hardwareDetails?.softwareAffected || [],
      errorMessage:        hardwareDetails?.errorMessage || null,
      screenshotAvailable: hardwareDetails?.screenshotAvailable || false,
    },

    // Contact logistics
    contactPreference:  contactPreference || 'Phone',
    bestTimeToReach:    bestTimeToReach || 'Business hours',
    campusLocation:     campusLocation || 'Worcester',
    urgency:            urgency || null,

    // Auto-populated
    studentId:      student.id,
    studentName:    student.name,
    studentEmail:   student.email,
    studentPhone:   student.phone,
    studentProgram: student.program,
    advisor:        student.advisor,
  };

  student.ticket = ticket;

  res.status(201).json({
    success: true,
    message: `Ticket ${ticket.id} created for ${student.name}.`,
    ticket,
    nextSteps: {
      trackTicket:    `GET /tickets/${ticket.id}`,
      updateStatus:   `PATCH /tickets/${ticket.id}/status`,
      studentProfile: `GET /customers/${student.id}`,
    },
  });
});

/* ── OTHER FULFILLMENT ───────────────────────────────────── */

app.get('/massgrant-plus/check/:program', (req,res) => {
  const program = decodeURIComponent(req.params.program);
  const eligible = massGrantPlusPrograms.some(p => p.toLowerCase().includes(program.toLowerCase()));
  res.json({ success:true, program, massGrantPlusEligible:eligible, maxAward:eligible?'$2,400/year':null,
    message: eligible ? `${program} qualifies for MassGrant Plus — up to $2,400/year. File FAFSA by March 1 (code 009743).` : `${program} does not qualify for MassGrant Plus.` });
});

app.get('/transfer-equivalency', (req,res) => {
  const { institution, course } = req.query;
  let r = transferEquivalency;
  if (institution) r = r.filter(x => x.institution.toLowerCase().includes(institution.toLowerCase()));
  if (course)      r = r.filter(x => x.course.toLowerCase() === course.toLowerCase());
  res.json({ success:true, found:r.length>0, count:r.length, results:r });
});

app.post('/orientation-registrations', (req,res) => {
  const { studentId, format, date, time, campus } = req.body;
  if (!studentId||!format) return res.status(400).json({ success:false, error:'studentId and format required' });
  const s = findStudent(studentId);
  if (!s) return notFound(res, `Student ${studentId} not found`);
  const reg = { id:`ORI-${1000+orientationRegs.length+1}`, studentId, format, date:format==='In-Person'?date:null, time:format==='In-Person'?time:null, campus:format==='In-Person'?campus:null, confirmedAt:ts(), status:'Confirmed' };
  orientationRegs.push(reg);
  res.status(201).json({ success:true, registration:reg, studentName:s.name });
});

app.post('/appointments', (req,res) => {
  const { studentId, department, date, time, format, notes } = req.body;
  if (!studentId||!department||!date||!time) return res.status(400).json({ success:false, error:'studentId, department, date, time required' });
  const s = findStudent(studentId);
  if (!s) return notFound(res, `Student ${studentId} not found`);
  const loc = { 'Academic Advising':'Founders Hall 105','Financial Aid':'Founders Hall 115','IT Help Desk':'LR-105','Career Services':'SS-120','Counseling':'SS-102','Disability Services':'SS-108','Registrar':'Founders Hall 121','Bursar':'Founders Hall 120' };
  const appt = { id:`APT-${2000+appointments.length+1}`, studentId, department, date, time, format:format||'In-Person', location:format==='Phone'?null:loc[department]||'See department', status:'Scheduled', notes:notes||'', createdAt:ts() };
  appointments.push(appt);
  res.status(201).json({ success:true, appointment:appt, studentName:s.name });
});

app.post('/callbacks', (req,res) => {
  const { name, phone, studentId, department, issue, preferredTime } = req.body;
  if (!name||!phone||!issue) return res.status(400).json({ success:false, error:'name, phone, issue required' });
  const cb = { id:`CB-${3000+callbacks.length+1}`, name, phone, studentId:studentId||null, department:department||'General', issue, preferredTime:preferredTime||'Business hours', status:'Pending', createdAt:ts() };
  callbacks.push(cb);
  res.status(201).json({ success:true, callback:cb, message:`Callback created for ${name}. Team will reach out within one business day.` });
});

app.get('/stats', (req,res) => {
  const tickets = students.filter(s=>s.ticket).map(s=>s.ticket);
  res.json({ success:true, totalStudents:students.length,
    tickets:{ total:tickets.length, open:tickets.filter(t=>t.status==='Open').length, inProgress:tickets.filter(t=>t.status==='In Progress').length, resolved:tickets.filter(t=>t.status==='Resolved').length },
    paymentPlans:paymentPlans.length, orientations:orientationRegs.length, appointments:appointments.length, callbacks:callbacks.length });
});

app.use((req,res) => res.status(404).json({ success:false, error:'Not found', hint:'Visit / for all endpoints' }));

app.listen(PORT, () => {
  console.log(`\n🎓 Gamma TC ARIA API v2.1 — port ${PORT}`);
  console.log(`   ${students.length} students · ${students.filter(s=>s.ticket).length} tickets loaded\n`);
});
