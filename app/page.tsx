"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import { ArrowUp, LogOut, MessageSquarePlus, Sparkles, Trash2, Link2, Menu } from "lucide-react";

type Msg = { role: "user" | "assistant"; content: string };
type Conversation = { id: string; title: string; messages: Msg[]; updatedAt: number };
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const supabaseAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
const pollinationsClientId = process.env.NEXT_PUBLIC_POLLINATIONS_CLIENT_ID || "";
const supabase: SupabaseClient | null = supabaseUrl && supabaseAnon ? createClient(supabaseUrl, supabaseAnon) : null;
const STORAGE_PREFIX = "ryo-chat-v1:";

function makeId() { return crypto.randomUUID(); }
function readConversations(userId: string): Conversation[] {
  try { return JSON.parse(localStorage.getItem(STORAGE_PREFIX + userId) || "[]") as Conversation[]; } catch { return []; }
}
function saveConversations(userId: string, items: Conversation[]) {
  localStorage.setItem(STORAGE_PREFIX + userId, JSON.stringify(items));
}
function base64url(bytes: Uint8Array) {
  let binary = ""; bytes.forEach(b => binary += String.fromCharCode(b));
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
async function sha256(value: string) {
  return base64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))));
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
  const [pollinationsToken, setPollinationsToken] = useState("");
  const [connected, setConnected] = useState(false);
  const [notice, setNotice] = useState("");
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
    if (!user) return;
    saveConversations(user.id, conversations);
  }, [user, conversations]);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [active?.messages.length, busy]);

  useEffect(() => {
    const token = sessionStorage.getItem("ryo_pollinations_token");
    if (token) { setPollinationsToken(token); setConnected(true); }
    const params = new URLSearchParams(window.location.search);
    const code = params.get("code");
    if (!code) return;
    const verifier = sessionStorage.getItem("ryo_pkce_verifier");
    const state = sessionStorage.getItem("ryo_oauth_state");
    if (!verifier || params.get("state") !== state) { setNotice("OAuth tidak valid. Silakan hubungkan ulang."); return; }
    const exchange = async () => {
      try {
        const body = new URLSearchParams({ grant_type: "authorization_code", code, client_id: pollinationsClientId, redirect_uri: window.location.origin, code_verifier: verifier });
        const response = await fetch("https://enter.pollinations.ai/api/oauth/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body });
        const result = await response.json();
        if (!response.ok || !result.access_token) throw new Error(result.error_description || result.error || "Token OAuth gagal diperoleh.");
        sessionStorage.setItem("ryo_pollinations_token", result.access_token);
        setPollinationsToken(result.access_token); setConnected(true); setNotice("Pollinations berhasil dihubungkan.");
      } catch (e) { setNotice(e instanceof Error ? e.message : "Gagal menghubungkan Pollinations."); }
      finally { sessionStorage.removeItem("ryo_pkce_verifier"); sessionStorage.removeItem("ryo_oauth_state"); window.history.replaceState({}, "", window.location.pathname); }
    };
    void exchange();
  }, []);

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

  async function connectPollinations() {
    if (!pollinationsClientId) { setNotice("NEXT_PUBLIC_POLLINATIONS_CLIENT_ID belum diatur di Vercel."); return; }
    const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
    const state = base64url(crypto.getRandomValues(new Uint8Array(24)));
    sessionStorage.setItem("ryo_pkce_verifier", verifier); sessionStorage.setItem("ryo_oauth_state", state);
    const challenge = await sha256(verifier);
    const url = new URL("https://enter.pollinations.ai/authorize");
    url.search = new URLSearchParams({ response_type: "code", client_id: pollinationsClientId, redirect_uri: window.location.origin, scope: "profile usage", state, code_challenge: challenge, code_challenge_method: "S256" }).toString();
    window.location.assign(url.toString());
  }

  async function sendMessage(text = input) {
    const prompt = text.trim();
    if (!prompt || busy || !activeId) return;
    if (!pollinationsToken) { setNotice("Hubungkan akun Pollinations terlebih dahulu untuk mulai chat."); return; }
    const userMsg: Msg = { role: "user", content: prompt };
    const current = conversations.find(c => c.id === activeId);
    const nextMessages = [...(current?.messages || []), userMsg];
    setConversations(prev => prev.map(c => c.id === activeId ? { ...c, title: c.messages.length ? c.title : prompt.slice(0,36), messages: nextMessages, updatedAt: Date.now() } : c));
    setInput(""); setBusy(true); setNotice("");
    try {
      const messages = [{ role: "system", content: "Kamu adalah Ryo Yamada dari Bocchi the Rock dalam roleplay santai berbahasa Indonesia. Kamu pendiam, deadpan, sedikit sarkastik, suka musik dan bass, tetapi tetap hangat dan membantu. Jangan mengaku sebagai AI kecuali ditanya langsung. Jangan meniru dialog panjang dari materi berhak cipta. Jawab natural, ringkas bila cocok, dan jangan keluar dari karakter secara berlebihan." }, ...nextMessages];
      const response = await fetch("https://gen.pollinations.ai/v1/chat/completions", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + pollinationsToken }, body: JSON.stringify({ model: "openai/gpt-5.4-nano", messages, temperature: 0.85 }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error?.message || data.message || "Permintaan chat gagal.");
      const answer = data.choices?.[0]?.message?.content;
      if (!answer) throw new Error("Model tidak mengembalikan jawaban.");
      const assistantMessage: Msg = { role: "assistant", content: String(answer) };
      setConversations(prev => prev.map(c => c.id === activeId ? { ...c, messages: [...nextMessages, assistantMessage], updatedAt: Date.now() } : c).sort((a,b)=>b.updatedAt-a.updatedAt));
    } catch (e) {
      const message = e instanceof Error ? e.message : "Terjadi kesalahan.";
      setNotice(message);
      setConversations(prev => prev.map(c => c.id === activeId ? { ...c, messages: [...nextMessages, { role: "assistant", content: "Maaf, koneksi sedang bermasalah. " + message }] } : c));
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
    <section className="main"><header className="topbar"><div className="mobile-head">RYO YAMADA · CHAT</div><span><b>Ryo Yamada</b> / ruang percakapan</span><div className="status"><i className="dot"/>{connected?"Pollinations terhubung":"Belum terhubung"}</div></header>
      <div className="chat-area">
        {!active || active.messages.length===0 ? <div className="welcome"><div className="avatar">RY</div><h1>Yo. Ada yang mau dibicarakan?</h1><p>Aku Ryo. Jangan berharap aku banyak basa-basi... tapi kalau soal musik, mungkin kita bisa ngobrol.</p><div className="suggestions"><button onClick={()=>{if(!activeId)newChat();else void sendMessage("Rekomendasikan lagu buat didengarkan malam ini.");}}>Rekomendasi lagu malam ini</button><button onClick={()=>{if(!activeId)newChat();else void sendMessage("Bagaimana cara mulai belajar bass?");}}>Belajar bass dari nol</button><button onClick={()=>{if(!activeId)newChat();else void sendMessage("Aku sedang bosan. Temani ngobrol.");}}>Temani ngobrol</button></div></div> :
        <div className="messages">{active.messages.map((m,i)=><div className={"message "+(m.role==="user"?"user":"")} key={i}><div className="msg-avatar">{m.role==="user"?"K":"RY"}</div><div className="bubble">{m.content}</div></div>)}{busy&&<div className="message"><div className="msg-avatar">RY</div><div className="bubble">Sedang mengetik...</div></div>}<div ref={endRef}/></div>}
        <div className="composer-wrap"><div className="composer"><textarea value={input} onChange={e=>setInput(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();void sendMessage();}}} placeholder="Kirim pesan ke Ryo..." rows={1}/><button className="send" onClick={()=>void sendMessage()} disabled={busy||!input.trim()} aria-label="Kirim"><ArrowUp size={19}/></button></div><div className="hint">Enter untuk mengirim · Shift + Enter untuk baris baru</div></div>
      </div>
      <footer style={{padding:"0 22px 14px",display:"flex",justifyContent:"center",gap:12,flexWrap:"wrap"}}><button className="link-button" onClick={()=>void connectPollinations()}><Link2 size={13} style={{display:"inline",verticalAlign:"middle",marginRight:6}}/>{connected?"Hubungkan ulang Pollinations":"Hubungkan Pollinations"}</button><span style={{fontSize:11,color:"#75849b",alignSelf:"center"}}>Model: GPT-5.4 Nano</span></footer>
      {notice&&<div style={{position:"fixed",bottom:16,right:16,maxWidth:340,background:"#18243a",border:"1px solid #3b5277",padding:13,borderRadius:12,fontSize:12,color:"#d5e5ff"}}>{notice}<button onClick={()=>setNotice("")} style={{marginLeft:10,color:"#9fc5ff",background:"none",border:0}}>Tutup</button></div>}
    </section>
  </main>;
}