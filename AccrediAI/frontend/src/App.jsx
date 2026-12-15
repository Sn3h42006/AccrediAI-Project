import { useEffect, useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import {
  Activity, BookOpenCheck, Bot, CheckCircle2, ChevronRight, ClipboardList,
  FileCheck2, FileText, FolderOpen, GraduationCap, LayoutDashboard, Loader2,
  MessageSquare, Search, Send, ShieldCheck, Sparkles, UploadCloud, X,
} from "lucide-react";

const API = import.meta.env.VITE_API_URL || "http://localhost:8000";
const fallbackCriteria = [
  ["Curricular Aspects", "Curriculum design and enrichment"],
  ["Teaching-Learning and Evaluation", "Learning processes and evaluation"],
  ["Research, Innovations and Extension", "Research, innovation and extension"],
  ["Infrastructure and Learning Resources", "Infrastructure and library resources"],
  ["Student Support and Progression", "Scholarships, placements and progression"],
  ["Governance, Leadership and Management", "Governance and institutional strategy"],
  ["Institutional Values and Best Practices", "Values, sustainability and best practices"],
].map(([name, focus], i) => ({ id: i + 1, name, focus }));

export default function App() {
  const [page, setPage] = useState("Overview");
  const [criteria, setCriteria] = useState(fallbackCriteria);
  const [documents, setDocuments] = useState([]);
  const [health, setHealth] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [question, setQuestion] = useState("");
  const [criterionFilter, setCriterionFilter] = useState("");
  const [messages, setMessages] = useState([
    { role: "assistant", content: "Hello! I'm AccrediAI. Upload institutional reports and evidence in the Knowledge Base, then ask me questions. I'll retrieve relevant passages and show their source documents." }
  ]);
  const [ssrCriterion, setSsrCriterion] = useState("1");
  const [institution, setInstitution] = useState("Your Institution");
  const [ssrFocus, setSsrFocus] = useState("");
  const [draft, setDraft] = useState("");
  const [draftSources, setDraftSources] = useState([]);
  const [gaps, setGaps] = useState(null);
  const [search, setSearch] = useState("");

  async function load() {
    try {
      const [h, c, d] = await Promise.all([
        fetch(`${API}/api/health`), fetch(`${API}/api/criteria`), fetch(`${API}/api/documents`)
      ]);
      setHealth(h.ok);
      if (c.ok) setCriteria(await c.json());
      if (d.ok) setDocuments(await d.json());
    } catch { setHealth(false); }
  }
  useEffect(() => { load(); }, []);

  const filteredDocs = useMemo(
    () => documents.filter(d => d.filename.toLowerCase().includes(search.toLowerCase())),
    [documents, search]
  );

  async function uploadFiles(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    setBusy(true); setNotice("");
    try {
      for (const file of files) {
        const form = new FormData(); form.append("file", file);
        const res = await fetch(`${API}/api/documents/upload`, { method: "POST", body: form });
        const data = await res.json();
        if (!res.ok) throw new Error(data.detail || "Upload failed");
        setNotice(`Indexed ${data.filename} — ${data.chunks} searchable chunks.`);
      }
      await load();
    } catch (e) { setNotice(e.message); }
    finally { setBusy(false); }
  }

  async function ask(e) {
    e?.preventDefault();
    if (!question.trim() || busy) return;
    const q = question.trim();
    setMessages(prev => [...prev, { role: "user", content: q }]);
    setQuestion(""); setBusy(true);
    try {
      const res = await fetch(`${API}/api/chat`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q, criterion: criterionFilter ? Number(criterionFilter) : null })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Request failed");
      setMessages(prev => [...prev, { role: "assistant", content: data.answer, sources: data.sources, mode: data.mode }]);
    } catch (e) {
      setMessages(prev => [...prev, { role: "assistant", content: `I couldn't reach the backend: ${e.message}. Check that the FastAPI server is running on port 8000.` }]);
    } finally { setBusy(false); }
  }

  async function generateSSR(e) {
    e.preventDefault(); setBusy(true); setDraft(""); setDraftSources([]);
    try {
      const res = await fetch(`${API}/api/ssr/generate`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ criterion: Number(ssrCriterion), institution_name: institution, focus: ssrFocus })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Generation failed");
      setDraft(data.draft); setDraftSources(data.sources || []);
    } catch (e) { setNotice(e.message); }
    finally { setBusy(false); }
  }

  async function runGapScan() {
    setBusy(true);
    try {
      const res = await fetch(`${API}/api/evidence/gap-analysis`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Gap scan failed");
      setGaps(data);
    } catch (e) { setNotice(e.message); }
    finally { setBusy(false); }
  }

  async function deleteDoc(id) {
    if (!confirm("Remove this document from the searchable knowledge base?")) return;
    const res = await fetch(`${API}/api/documents/${id}`, { method: "DELETE" });
    if (res.ok) { setNotice("Document removed from the index."); load(); }
  }

  const nav = [
    ["Overview", LayoutDashboard], ["AI Assistant", MessageSquare],
    ["Knowledge Base", FolderOpen], ["SSR Generator", FileCheck2],
    ["Evidence Gap Analysis", ShieldCheck],
  ];

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-icon"><GraduationCap size={23}/></div>
          <div><strong>Accredi<span>AI</span></strong><small>ACCREDITATION INTELLIGENCE</small></div>
        </div>
        <div className="workspace-label">WORKSPACE</div>
        <nav>
          {nav.map(([label, Icon]) => (
            <button key={label} className={`nav-item ${page === label ? "active" : ""}`} onClick={() => setPage(label)}>
              <Icon size={18}/><span>{label}</span>{page === label && <ChevronRight size={15} className="nav-arrow"/>}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="status-card">
            <div className="status-heading"><span className={`status-dot ${health ? "online" : ""}`}></span> System status</div>
            <p>{health ? "API connected" : "Backend not connected"}</p>
            <small>{documents.length} documents indexed</small>
          </div>
          <div className="profile"><div className="avatar">IQ</div><div><b>IQAC Workspace</b><small>Faculty access</small></div></div>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div className="breadcrumb">Workspace <ChevronRight size={14}/> <b>{page}</b></div>
          <div className="top-actions"><span className="secure"><ShieldCheck size={14}/> Evidence-first AI</span><div className="avatar small">IQ</div></div>
        </header>

        <div className="content">
          {notice && <div className="notice"><span>{notice}</span><button onClick={() => setNotice("")}><X size={15}/></button></div>}

          {page === "Overview" && <Overview documents={documents} criteria={criteria} setPage={setPage} health={health} runGapScan={runGapScan} gaps={gaps}/>}

          {page === "AI Assistant" && <section>
            <PageTitle eyebrow="CONVERSATIONAL INTELLIGENCE" title="Ask your accreditation assistant" desc="Ask questions grounded in your uploaded institutional records. Source documents are shown with every retrieval."/>
            <div className="chat-layout">
              <div className="chat-panel">
                <div className="chat-top"><div className="assistant-mark"><Bot size={19}/></div><div><b>AccrediAI Assistant</b><small><span className="status-dot online"></span> RAG knowledge assistant</small></div><span className="model-pill">RAG ENABLED</span></div>
                <div className="messages">
                  {messages.map((m, i) => <div className={`message-row ${m.role}`} key={i}>
                    <div className="message-avatar">{m.role === "assistant" ? <Bot size={16}/> : "You"}</div>
                    <div className="message-body"><div className="bubble"><ReactMarkdown>{m.content}</ReactMarkdown></div>
                      {m.sources?.length > 0 && <div className="source-list"><b><BookOpenCheck size={13}/> Retrieved sources</b>{m.sources.map((s, j) => <div className="source-chip" key={j}><FileText size={13}/><span>{s.filename}</span><small>chunk {s.chunk}</small></div>)}</div>}
                    </div>
                  </div>)}
                  {busy && <div className="loading-line"><Loader2 className="spin" size={16}/> Searching institutional knowledge…</div>}
                </div>
                <form className="chat-composer" onSubmit={ask}>
                  <select value={criterionFilter} onChange={e => setCriterionFilter(e.target.value)}><option value="">All criteria</option>{criteria.map(c => <option value={c.id} key={c.id}>Criterion {c.id}</option>)}</select>
                  <input value={question} onChange={e => setQuestion(e.target.value)} placeholder="Ask about institutional evidence, criteria, reports…" />
                  <button className="send-btn" disabled={busy || !question.trim()}><Send size={17}/></button>
                </form>
                <div className="chat-foot">AI-generated content must be verified by authorized faculty before official use.</div>
              </div>
              <div className="side-info"><div className="side-card"><Sparkles size={18}/><h3>Try asking</h3>{["Summarize our research activities and outcomes.","What evidence supports student progression?","Draft a summary of our institutional best practices.","Which documents mention faculty development?"].map(x => <button className="suggestion" key={x} onClick={() => setQuestion(x)}>{x}<ChevronRight size={14}/></button>)}</div><div className="side-card muted-card"><b>Knowledge base</b><div className="big-number">{documents.length}</div><p>Documents currently indexed for retrieval.</p><button className="text-link" onClick={() => setPage("Knowledge Base")}>Manage documents <ChevronRight size={14}/></button></div></div>
            </div>
          </section>}

          {page === "Knowledge Base" && <section>
            <PageTitle eyebrow="INSTITUTIONAL KNOWLEDGE" title="Knowledge base" desc="Upload reports and evidence to build your institution-specific retrieval system."/>
            <label className="upload-zone">
              <input type="file" accept=".pdf,.docx,.txt" multiple onChange={e => uploadFiles(e.target.files)}/>
              <div className="upload-icon"><UploadCloud size={25}/></div><h3>{busy ? "Processing documents…" : "Drop files here or browse"}</h3><p>PDF, DOCX, TXT · Maximum 20 MB per file</p><span className="primary-btn">{busy ? <Loader2 className="spin" size={15}/> : <UploadCloud size={15}/>} Upload documents</span>
            </label>
            <div className="section-head"><div><h2>Indexed documents</h2><p>Documents are split into semantic chunks for retrieval.</p></div><div className="searchbox"><Search size={15}/><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search files"/></div></div>
            <div className="document-table"><div className="table-head"><span>DOCUMENT</span><span>TYPE</span><span>STATUS</span><span></span></div>
              {filteredDocs.length ? filteredDocs.map(d => <div className="table-row" key={d.document_id}><div className="doc-name"><div className="file-icon"><FileText size={17}/></div><b>{d.filename}</b></div><span className="file-type">{d.filename.split(".").pop().toUpperCase()}</span><span className="indexed"><CheckCircle2 size={14}/> Indexed</span><button className="icon-btn" title="Remove document" onClick={() => deleteDoc(d.document_id)}><X size={16}/></button></div>) : <div className="empty-state"><FolderOpen size={25}/><b>No documents found</b><p>Upload institutional records to start building your knowledge base.</p></div>}
            </div>
            <div className="info-banner"><ShieldCheck size={18}/><div><b>Evidence traceability</b><p>AccrediAI retrieves relevant passages and displays the originating filename. Keep original documents as the authoritative record.</p></div></div>
          </section>}

          {page === "SSR Generator" && <section>
            <PageTitle eyebrow="DOCUMENTATION WORKFLOW" title="SSR section generator" desc="Create a structured, evidence-aware draft for a selected NAAC criterion."/>
            <div className="generator-layout">
              <form className="form-card" onSubmit={generateSSR}>
                <div className="form-card-title"><div className="soft-icon"><ClipboardList size={19}/></div><div><h2>Draft configuration</h2><p>Provide context for the section you want to prepare.</p></div></div>
                <label>Institution name<input value={institution} onChange={e => setInstitution(e.target.value)} placeholder="Enter institution name"/></label>
                <label>NAAC criterion<select value={ssrCriterion} onChange={e => setSsrCriterion(e.target.value)}>{criteria.map(c => <option key={c.id} value={c.id}>Criterion {c.id} — {c.name}</option>)}</select></label>
                <label>Additional instructions <textarea rows="5" value={ssrFocus} onChange={e => setSsrFocus(e.target.value)} placeholder="e.g. Focus on the last five academic years, include research publications and funded projects…"/></label>
                <div className="helper-note"><ShieldCheck size={15}/> Unsupported facts will be marked for faculty verification.</div>
                <button className="primary-btn wide" disabled={busy}>{busy ? <Loader2 className="spin" size={16}/> : <Sparkles size={16}/>} Generate SSR draft</button>
              </form>
              <div className="draft-panel">
                <div className="draft-head"><div><h2>Generated draft</h2><p>Editable working copy · Not an official submission</p></div><button className="outline-btn" disabled={!draft} onClick={() => navigator.clipboard.writeText(draft)}>Copy draft</button></div>
                {draft ? <><div className="markdown-draft"><ReactMarkdown>{draft}</ReactMarkdown></div>{draftSources.length > 0 && <div className="draft-sources"><b>Sources used</b>{draftSources.map((s,i)=><span key={i}><FileText size={13}/>{s.filename}</span>)}</div>}</> : <div className="empty-draft"><div className="empty-draft-icon"><FileCheck2 size={27}/></div><b>Your SSR draft will appear here</b><p>Choose a criterion and generate a draft using your indexed institutional evidence.</p></div>}
              </div>
            </div>
          </section>}

          {page === "Evidence Gap Analysis" && <section>
            <PageTitle eyebrow="EVIDENCE READINESS" title="Evidence gap analysis" desc="A preliminary scan of retrieved institutional text against a starter checklist for each criterion."/>
            <div className="gap-intro"><div className="gap-icon"><Activity size={21}/></div><div><b>Run an evidence scan</b><p>AccrediAI checks whether selected evidence topics appear in retrieved document text. This is a heuristic, not an official NAAC score or compliance determination.</p></div><button className="primary-btn" onClick={runGapScan} disabled={busy}>{busy ? <Loader2 className="spin" size={15}/> : <Search size={15}/>} Run scan</button></div>
            {gaps && <div className="gap-results"><div className="scan-summary"><div><small>DOCUMENTS INDEXED</small><b>{gaps.documents_count}</b></div><div><small>CRITERIA REVIEWED</small><b>7</b></div><div><small>ASSESSMENT</small><b>Preliminary</b></div></div>
              <div className="criteria-grid">{gaps.results.map(r => <div className="gap-card" key={r.criterion.id}><div className="gap-card-head"><span>CRITERION {r.criterion.id}</span><b>{r.criterion.name}</b></div><div className="gap-counts"><span className="match-count">{r.mapped.length} possible matches</span><span className="missing-count">{r.potential_gaps.length} not found</span></div>
                {r.mapped.map((x,i)=><div className="gap-item matched" key={`m${i}`}><CheckCircle2 size={14}/>{x.item}</div>)}{r.potential_gaps.map((x,i)=><div className="gap-item missing" key={`g${i}`}><X size={14}/>{x.item}</div>)}<small className="caveat">{r.note}</small></div>)}</div>
            </div>}
            {!gaps && <div className="empty-state large"><ShieldCheck size={30}/><b>No scan has been run yet</b><p>Run the scan to see possible evidence matches and topics not found in your indexed documents.</p></div>}
          </section>}
        </div>
        <footer>AccrediAI <span>·</span> Institutional quality assurance workspace <span>·</span> Verify against current official NAAC requirements</footer>
      </main>
    </div>
  );
}

function PageTitle({ eyebrow, title, desc }) {
  return <div className="page-title"><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{desc}</p></div>;
}

function Overview({ documents, criteria, setPage, health, runGapScan, gaps }) {
  return <section>
    <div className="welcome-row"><div><div className="eyebrow">INSTITUTIONAL QUALITY ASSURANCE</div><h1>Good afternoon, Faculty <span>✦</span></h1><p>Your accreditation workspace is ready. Build your evidence base and turn institutional records into structured insights.</p></div><div className="welcome-art"><div className="art-orbit orbit-one"></div><div className="art-orbit orbit-two"></div><div className="art-center"><GraduationCap size={34}/></div><Sparkles className="art-spark" size={18}/></div></div>
    <div className="stats-grid">
      <Stat icon={FolderOpen} label="Indexed documents" value={documents.length} detail="Institutional knowledge base"/>
      <Stat icon={BookOpenCheck} label="NAAC criteria" value="07" detail="Criteria-wise workspace"/>
      <Stat icon={Activity} label="API status" value={health ? "Online" : "Offline"} detail={health ? "Backend connected" : "Start FastAPI backend"}/>
      <Stat icon={ShieldCheck} label="Evidence mode" value="RAG" detail="Source-grounded retrieval"/>
    </div>
    <div className="overview-grid">
      <div className="overview-main">
        <div className="section-head"><div><h2>Accreditation criteria</h2><p>Explore the seven NAAC criteria areas.</p></div><span className="subtle-tag">7 AREAS</span></div>
        <div className="criteria-list">{criteria.map(c=><button className="criterion-row" key={c.id} onClick={() => setPage("SSR Generator")}><div className="criterion-number">{String(c.id).padStart(2,"0")}</div><div className="criterion-text"><b>{c.name}</b><small>{c.focus}</small></div><ChevronRight size={17}/></button>)}</div>
      </div>
      <div className="overview-side">
        <div className="action-card"><div className="action-icon purple"><MessageSquare size={20}/></div><h3>Ask your AI assistant</h3><p>Query institutional reports and get answers with source references.</p><button className="text-link" onClick={() => setPage("AI Assistant")}>Start conversation <ChevronRight size={14}/></button></div>
        <div className="action-card"><div className="action-icon blue"><FileCheck2 size={20}/></div><h3>Prepare SSR sections</h3><p>Generate structured drafts grounded in your uploaded documents.</p><button className="text-link" onClick={() => setPage("SSR Generator")}>Open SSR generator <ChevronRight size={14}/></button></div>
        <div className="action-card"><div className="action-icon green"><ShieldCheck size={20}/></div><h3>Check evidence readiness</h3><p>Identify topics that may need additional supporting records.</p><button className="text-link" onClick={() => { setPage("Evidence Gap Analysis"); runGapScan(); }}>Run evidence scan <ChevronRight size={14}/></button></div>
      </div>
    </div>
    <div className="bottom-tip"><Sparkles size={17}/><div><b>Start with your institutional knowledge base</b><p>Upload your latest SSR, annual reports, institutional policies, and supporting evidence to get context-aware results.</p></div><button className="outline-btn" onClick={() => setPage("Knowledge Base")}>Upload documents</button></div>
  </section>;
}

function Stat({ icon: Icon, label, value, detail }) {
  return <div className="stat-card"><div className="stat-top"><span>{label}</span><Icon size={17}/></div><strong>{value}</strong><small>{detail}</small></div>;
}
