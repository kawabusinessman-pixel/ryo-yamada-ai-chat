"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import type { MLCEngine } from "@mlc-ai/web-llm";
import { ArrowUp, LogOut, MessageSquarePlus, Trash2, Cpu, LoaderCircle } from "lucide-react";

type Msg = { role: "user" | "assistant"; content: string };
type Conversation = { id: string; title: string; messages: Msg[]; updatedAt: number };
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const supabaseAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
const supabase: SupabaseClient | null = supabaseUrl && supabaseAnon ? createClient(supabaseUrl, supabaseAnon) : null;
const STORAGE_PREFIX = "ryo-chat-v1:";
const MODEL_ID = "Qwen2.5-1.5B-Instruct-q4f16_1-MLC";
const SYSTEM_PROMPT = "Kamu adalah Ryo Yamada dari Bocchi the Rock dalam roleplay santai berbahasa Indonesia. Kamu pendiam, deadpan, sedikit sarkastik, suka musik dan bass, tetapi tetap hangat dan membantu. Jangan mengaku sebagai AI kecuali ditanya langsung. Jangan meniru dialog panjang dari materi berhak cipta. Jawab natural, ringkas bila cocok, dan jangan keluar dari karakter secara berlebihan.";

function makeId() { return crypto.randomUUID(); }
function readConversations(userId: string): Conversation[] {
  try { return JSON.parse(localStorage.getItem(STORAGE_PREFIX + userId) || "[]") as Conversation[]; } catch { return []; }
}
function saveConversations(userId: string, items: Conversation[]) {
  localStorage.setItem(STORAGE_PREFIX + userId, JSON.stringify(items));
}

export default function Home() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [register, setRegister] = useState(false);
  const [authError, setAuthError] = useState("");
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState("");
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [modelReady, setModelReady] = useState(false);
  const [modelLoading, setModelLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [modelStatus, setModelStatus] = useState("Model belum dimuat");
  const [notice, setNotice] = useState("");
  const engineRef = useRef<MLCEngine | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const active = useMemo(() => conversations.find(c => c.id === activeId) || null, [conversations, activeId]);

  useEffect(() => {
    if (!supabase) { setAuthReady(true); return; }
    supabase.auth.getSession().then(({ data }) => { setUser(data.session?.user ?? null); setAuthReady(true); });
    const { data } = supabase.auth.onAuthStateChange((_event, session) => setUser(session?.user ?? null));
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!user) { setConversations([]); setActiveId(""); return; }
    const items = readConversations(user.id).sort((a,b) => b.updatedAt-a.updatedAt);
    setConversations(items); setActiveId(items[0]?.id || "");
  }, [user]);

  useEffect(() => {
    if (user) saveConversations(user.id, conversations);
  }, [user, conversations]);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [active?.messages.length, busy]);

  const newChat = useCallback(() => {
    const item = { id: makeId(), title: "Percakapan baru", messages: [], updatedAt: Date.now() };
    setConversations(prev => [item, ...prev]); setActiveId(item.id);
  }, []);

  async function handleAuth(e: React.FormEvent) {
    e.preventDefault(); setAuthError("");
    if (!supabase) { setAuthError("Konfigurasi Supabase belum dipasang. Isi environment variables di Vercel."); return; }
    const result = register ? await supabase.auth.signUp({ email, password }) : await supabase.auth.signInWithPassword({ email, password });
    if (result.error) setAuthError(result.error.message);
    else if (register && !result.data.session) setAuthError("Akun dibuat. Periksa email untuk konfirmasi sebelum masuk.");
  }

  async function loadModel() {
    if (engineRef.current || modelLoading) return;
    if (typeof navigator === "undefined" || !("gpu" in navigator)) {
      setNotice("Browser ini belum menyediakan WebGPU. Coba Chrome versi terbaru pada perangkat yang mendukung WebGPU.");
      setModelStatus("WebGPU tidak tersedia");
      return;
    }
    setModelLoading(true); setProgress(0); setNotice("");
    setModelStatus("Menyiapkan mesin AI lokal...");
    try {
      const { CreateMLCEngine } = await import("@mlc-ai/web-llm");
      const engine = await CreateMLCEngine(MODEL_ID, {
        initProgressCallback: (info) => {
          const value = typeof info.progress === "number" ? info.progress : 0;
          setProgress(Math.max(0, Math.min(100, Math.round(value * 100))));
          setModelStatus(info.text || "Mengunduh dan menyiapkan model...");
        },
      });
      engineRef.current = engine;
      setModelReady(true); setProgress(100); setModelStatus("Ryo siap diajak bicara · berjalan di perangkat");
    } catch (e) {
      const message = e instanceof Error ? e.message : "Gagal memuat model lokal.";
      setModelStatus("Gagal memuat model");
      setNotice(message + " Pastikan ruang penyimpanan dan memori perangkat cukup, lalu coba lagi.");
    } finally { setModelLoading(false); }
  }

  async function sendMessage(text = input) {
    const prompt = text.trim();
    if (!prompt || busy) return;
    if (!activeId) { setNotice("Buat percakapan baru terlebih dahulu."); return; }
    const current = conversations.find(c => c.id === activeId);
    const nextMessages: Msg[] = [...(current?.messages || []), { role: "user", content: prompt }];
    setConversations(prev => prev.map(c => c.id === activeId ? { ...c, title: c.messages.length ? c.title : prompt.slice(0,36), messages: nextMessages, updatedAt: Date.now() } : c));
    setInput(""); setBusy(true); setNotice("");
    try {
      if (!engineRef.current) await loadModel();
      const engine = engineRef.current;
      if (!engine) throw new Error("Model belum berhasil dimuat. Periksa dukungan WebGPU lalu coba lagi.");
      const messages = [
        { role: "system" as const, content: SYSTEM_PROMPT },
        ...nextMessages.map(m => ({ role: m.role, content: m.content })),
      ];
      const result = await engine.chat.completions.create({ messages, temperature: 0.8, max_tokens: 700 });
      const answer = result.choices[0]?.message?.content;
      if (!answer) throw new Error("Model tidak mengembalikan jawaban.");
      setConversations(prev => prev.map(c => c.id === activeId ? { ...c, messages: [...nextMessages, { role: "assistant" as const, content: String(answer) }], updatedAt: Date.now() } : c).sort((a,b)=>b.updatedAt-a.updatedAt));
    } catch (e) {
      const message = e instanceof Error ? e.message : "Terjadi kesalahan saat menjalankan model.";
      setNotice(message);
      setConversations(prev => prev.map(c => c.id === activeId ? { ...c, messages: [...nextMessages, { role: "assistant", content: "Aku belum bisa menjawab. " + message }] } : c));
    } finally { setBusy(false); }
  }

  function deleteChat(id: string) {
    const next = conversations.filter(c => c.id !== id); setConversations(next);
    if (activeId === id) setActiveId(next[0]?.id || "");
  }
  async function signOut() { if (supabase) await supabase.auth.signOut(); }

  if (!authReady) return <div className="auth-screen"><div className="auth-card">Memuat...</div></div>;
  if (!user) return <main className="auth-screen"><section className="auth-card">
    <div className="brand"><div className="brand-mark">R</div><div><strong>RYO YAMADA</strong><small>AI CHAT ROOM</small></div></div>
    <h1>{register ? "Buat akun baru." : "Kembali lagi."}</h1><p>Masuk untuk menyimpan percakapanmu dan melanjutkan kapan saja.</p>
    <form onSubmit={handleAuth}><label>Email</label><input className="field" type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="nama@email.com" required/><label>Password</label><input className="field" type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="Minimal 6 karakter" minLength={6} required/><button className="primary" type="submit">{register ? "Daftar akun" : "Masuk"}</button></form>
    {authError && <div className="error">{authError}</div>}
    <button className="link-button" onClick={()=>{setRegister(!register);setAuthError("");}}>{register ? "Sudah punya akun? Masuk" : "Belum punya akun? Daftar"}</button>
    {!supabase && <div className="connect">Konfigurasi Supabase belum tersedia. Tambahkan URL dan anon key di environment variables agar autentikasi aktif.</div>}
  </section></main>;

  return <main className="shell">
    <aside className="sidebar"><div className="brand"><div className="brand-mark">R</div><div><strong>RYO YAMADA</strong><small>AI CHAT ROOM</small></div></div>
      <button className="new-chat" onClick={newChat}><MessageSquarePlus size={16}/> Percakapan baru</button>
      <div><div className="side-label">Riwayat chat</div><div className="history">{conversations.map(c=><button key={c.id} className={c.id===activeId?"active":""} onClick={()=>setActiveId(c.id)} title={c.title}>{c.title}<span style={{float:"right",opacity:.45}} onClick={e=>{e.stopPropagation();deleteChat(c.id);}}><Trash2 size={13}/></span></button>)}</div></div>
      <div className="side-bottom"><div className="side-label">Akun</div><div className="account">{user.email}</div><button className="link-button" onClick={signOut}><LogOut size={13} style={{display:"inline",verticalAlign:"middle",marginRight:7}}/>Keluar</button></div>
    </aside>
    <section className="main"><header className="topbar"><div className="mobile-head">RYO YAMADA · CHAT</div><span><b>Ryo Yamada</b> / ruang percakapan</span><div className="status"><i className="dot"/>{modelReady?"AI lokal aktif":modelLoading?"Memuat model":"AI lokal belum aktif"}</div></header>
      <div className="chat-area">
        {!active || active.messages.length===0 ? <div className="welcome"><div className="avatar">RY</div><h1>Yo. Ada yang mau dibicarakan?</h1><p>Aku Ryo. Jangan berharap aku banyak basa-basi... tapi kalau soal musik, mungkin kita bisa ngobrol.</p><div className="suggestions"><button onClick={()=>void sendMessage("Rekomendasikan lagu buat didengarkan malam ini.")}>Rekomendasi lagu malam ini</button><button onClick={()=>void sendMessage("Bagaimana cara mulai belajar bass?")}>Belajar bass dari nol</button><button onClick={()=>void sendMessage("Aku sedang bosan. Temani ngobrol.")}>Temani ngobrol</button></div></div> :
        <div className="messages">{active.messages.map((m,i)=><div className={"message "+(m.role==="user"?"user":"")} key={i}><div className="msg-avatar">{m.role==="user"?"K":"RY"}</div><div className="bubble">{m.content}</div></div>)}{busy&&<div className="message"><div className="msg-avatar">RY</div><div className="bubble">Sedang berpikir...</div></div>}<div ref={endRef}/></div>}
        <div className="composer-wrap"><div className="composer"><textarea value={input} onChange={e=>setInput(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();void sendMessage();}}} placeholder="Kirim pesan ke Ryo..." rows={1}/><button className="send" onClick={()=>void sendMessage()} disabled={busy||!input.trim()} aria-label="Kirim"><ArrowUp size={19}/></button></div><div className="hint">Enter untuk mengirim · Shift + Enter untuk baris baru</div></div>
      </div>
      <footer style={{padding:"0 22px 14px",display:"flex",justifyContent:"center",gap:12,flexWrap:"wrap",alignItems:"center"}}>
        <button className="link-button" onClick={()=>void loadModel()} disabled={modelReady||modelLoading}><Cpu size={14} style={{display:"inline",verticalAlign:"middle",marginRight:6}}/>{modelReady?"Model siap":modelLoading?"Memuat model...":"Aktifkan AI lokal"}</button>
        <span style={{fontSize:11,color:"#75849b"}}>Qwen2.5 1.5B · WebLLM · WebGPU</span>
      </footer>
      {(modelLoading||modelStatus!=="Model belum dimuat")&&<div style={{padding:"0 22px 12px",textAlign:"center",fontSize:11,color:"#9bb0cc"}}>{modelStatus}{modelLoading&&<div style={{height:5,maxWidth:300,margin:"8px auto 0",background:"#263650",borderRadius:9,overflow:"hidden"}}><div style={{height:"100%",width:progress+"%",background:"#68a8ff",transition:"width .2s"}}/></div>}</div>}
      {notice&&<div style={{position:"fixed",bottom:16,right:16,maxWidth:340,background:"#18243a",border:"1px solid #3b5277",padding:13,borderRadius:12,fontSize:12,color:"#d5e5ff",zIndex:20}}>{notice}<button onClick={()=>setNotice("")} style={{marginLeft:10,color:"#9fc5ff",background:"none",border:0}}>Tutup</button></div>}
    </section>
  </main>;
}
