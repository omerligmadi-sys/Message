import { useEffect, useMemo, useRef, useState } from 'react';
import { Archive, ArrowLeft, Bell, Check, CheckCheck, ChevronDown, CircleHelp, Copy, EllipsisVertical, FilePlus, Filter, Image, MessageCircle, MessagesSquare, Mic, MoreVertical, Paperclip, Phone, Pin, Plus, Search, Send, Settings, Smile, Sun, Users, Video, X, Moon, Trash2, Pencil, Download, Upload, UserRound, BookOpen, Sparkles } from 'lucide-react';
import { db, defaultSettings } from './db/db';
import type { AppSettings, Character, Chat, Message } from './types';
import { OpenAIProvider } from './services/ai/OpenAIProvider';

const provider = new OpenAIProvider();
type Tab = 'chats'|'updates'|'communities'|'calls'|'you';
const tabLabels: Record<Tab,string> = { chats:'Chats', updates:'Updates', communities:'Communities', calls:'Calls', you:'You' };
const formatTime = (n:number) => new Date(n).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});
const uid = () => crypto.randomUUID();

export default function App() {
  const [tab,setTab] = useState<Tab>('chats');
  const [characters,setCharacters] = useState<Character[]>([]);
  const [chats,setChats] = useState<Chat[]>([]);
  const [messages,setMessages] = useState<Message[]>([]);
  const [settings,setSettings] = useState<AppSettings>(defaultSettings);
  const [activeChat,setActiveChat] = useState<string|null>(null);
  const [search,setSearch] = useState('');
  const [filter,setFilter] = useState<'all'|'unread'|'pinned'|'groups'>('all');
  const [draft,setDraft] = useState('');
  const [typing,setTyping] = useState(false);
  const [menuChat,setMenuChat] = useState<string|null>(null);
  const [showCharacterForm,setShowCharacterForm] = useState(false);
  const [editingCharacter,setEditingCharacter] = useState<Character|null>(null);
  const [showGroupForm,setShowGroupForm] = useState(false);
  const [showSettings,setShowSettings] = useState(false);
  const [showArchived,setShowArchived] = useState(false);
  const [replyTo,setReplyTo] = useState<Message|null>(null);
  const [toast,setToast] = useState('');
  const [chatSearch,setChatSearch] = useState(false);
  const [showChatInfo,setShowChatInfo] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const refresh = async () => {
    const [c,ch,m,s] = await Promise.all([db.characters.toArray(),db.chats.toArray(),db.messages.toArray(),db.settings.get('main')]);
    setCharacters(c); setChats(ch.sort((a,b)=>Number(b.pinned)-Number(a.pinned)||b.updatedAt-a.updatedAt)); setMessages(m.sort((a,b)=>a.createdAt-b.createdAt)); if(s) setSettings(s.value);
  };
  useEffect(()=>{ void refresh(); },[]);
  useEffect(()=>{ bottomRef.current?.scrollIntoView({behavior:'smooth'}); },[messages,typing,activeChat]);
  useEffect(()=>{ if(toast){ const t=setTimeout(()=>setToast(''),2200); return ()=>clearTimeout(t); } },[toast]);

  const currentChat = chats.find(c=>c.id===activeChat) ?? null;
  const currentMessages = useMemo(()=>messages.filter(m=>m.chatId===activeChat),[messages,activeChat]);
  const getCharacter = (id:string) => characters.find(c=>c.id===id);
  const unreadTotal = chats.reduce((n,c)=>n+c.unread,0);
  const visibleChats = chats.filter(c=>showArchived?c.archived:!c.archived).filter(c=>{
    const match = `${c.title} ${c.kind==='group'?'group':''} ${c.memberIds.map(id=>getCharacter(id)?.source??'').join(' ')}`.toLowerCase().includes(search.toLowerCase());
    return match && (filter==='all'||(filter==='unread'&&c.unread>0)||(filter==='pinned'&&c.pinned)||(filter==='groups'&&c.kind==='group'));
  });

  async function saveSettings(next:AppSettings){ setSettings(next); await db.settings.put({id:'main',value:next}); }
  async function openChat(chat:Chat){ setActiveChat(chat.id); setTab('chats'); setShowArchived(false); await db.chats.update(chat.id,{unread:0}); await refresh(); }
  async function sendMessage(){
    const text=draft.trim(); if(!text||!currentChat) return;
    const chatSnapshot=currentChat;
    const msg:Message={id:uid(),chatId:chatSnapshot.id,senderId:'me',senderName:settings.profileName,text,createdAt:Date.now(),status:'read',replyTo:replyTo?.id};
    await db.messages.add(msg); setDraft(''); setReplyTo(null); await db.chats.update(chatSnapshot.id,{updatedAt:Date.now()}); await refresh();
    const members=chatSnapshot.memberIds.map(getCharacter).filter((c):c is Character=>Boolean(c));
    if(!members.length){setToast('This chat has no available characters');return;}
    setTyping(true);
    try {
      // Private chats get one reply. Groups invite up to three distinct members, with
      // a deterministic rotation so the same member does not always speak first.
      const previousBots=currentMessages.filter(m=>m.senderId!=='me').slice(-3).map(m=>m.senderId);
      let responders=members;
      if(chatSnapshot.kind==='group'){
        const sorted=[...members].sort((a,b)=>previousBots.includes(a.id)?1:previousBots.includes(b.id)?-1:0);
        const count=Math.min(sorted.length, text.length>90?3:2);
        responders=sorted.slice(0,count);
      }
      let rollingHistory=[...currentMessages,msg].map(m=>({role:m.senderId==='me'?'user' as const:'assistant' as const,text:`${m.senderName}: ${m.text}`}));
      let memory=chatSnapshot.memorySummary??'';
      for(const character of responders){
        const result=await provider.generateReply(character,rollingHistory,memory);
        const response:Message={id:uid(),chatId:chatSnapshot.id,senderId:character.id,senderName:character.name,text:result.reply,createdAt:Date.now(),status:'read'};
        await db.messages.add(response);
        rollingHistory=[...rollingHistory,{role:'assistant' as const,text:`${character.name}: ${result.reply}`}];
        memory=result.memorySummary || memory;
        await db.chats.update(chatSnapshot.id,{updatedAt:Date.now(),memorySummary:memory});
      }
    } catch (error) {
      const message=error instanceof Error?error.message:'AI reply failed.';
      await db.messages.add({id:uid(),chatId:chatSnapshot.id,senderId:'system',senderName:'System',text:`I couldn't connect to the AI service: ${message}`,createdAt:Date.now(),status:'read'});
    } finally { setTyping(false); await refresh(); }
  }
  async function createCharacter(data:Omit<Character,'id'|'createdAt'>,id?:string){
    const character:Character={...data,id:id??uid(),createdAt:Date.now()}; await db.characters.put(character);
    const existing=chats.find(c=>c.memberIds.includes(character.id));
    if(!existing) await db.chats.add({id:`chat-${character.id}`,title:character.name,avatar:character.avatar,kind:'private',memberIds:[character.id],pinned:false,muted:false,archived:false,unread:0,updatedAt:Date.now()});
    setShowCharacterForm(false); setEditingCharacter(null); await refresh(); setToast('Character saved');
  }
  async function deleteCharacter(id:string){ await db.characters.delete(id); const related=chats.filter(c=>c.memberIds.includes(id)); for(const c of related){ if(c.kind==='private'){await db.messages.where('chatId').equals(c.id).delete();await db.chats.delete(c.id);}else{await db.chats.update(c.id,{memberIds:c.memberIds.filter(x=>x!==id)});} } await refresh(); setToast('Character deleted'); }
  async function createGroup(title:string,memberIds:string[]){ if(!title.trim()||memberIds.length<2)return; const chat:Chat={id:uid(),title,avatar:'👥',kind:'group',memberIds,pinned:false,muted:false,archived:false,unread:0,updatedAt:Date.now()}; await db.chats.add(chat); await refresh(); setShowGroupForm(false); setActiveChat(chat.id); }
  async function toggleChat(id:string,key:'pinned'|'muted'|'archived'){ const c=chats.find(x=>x.id===id); if(c) await db.chats.update(id,{[key]:!c[key]}); setMenuChat(null); await refresh(); }
  async function deleteChat(id:string){ await db.messages.where('chatId').equals(id).delete(); await db.chats.delete(id); setMenuChat(null); if(activeChat===id)setActiveChat(null); await refresh(); }
  async function exportData(){ const data={version:2,app:'Character Messenger',exportedAt:new Date().toISOString(),characters:await db.characters.toArray(),chats:await db.chats.toArray(),messages:await db.messages.toArray(),settings:(await db.settings.get('main'))?.value??defaultSettings}; const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'}); const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='character-messenger-backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1500); }
  async function importData(file:File){ try{const data=JSON.parse(await file.text()); if(!Array.isArray(data.characters)||!Array.isArray(data.chats)||!Array.isArray(data.messages)||!data.characters.every((x:any)=>x&&typeof x.id==='string')||!data.chats.every((x:any)=>x&&typeof x.id==='string')||!data.messages.every((x:any)=>x&&typeof x.id==='string'&&typeof x.chatId==='string'))throw new Error('Invalid backup'); await db.transaction('rw',db.characters,db.chats,db.messages,db.settings,async()=>{await db.characters.clear();await db.chats.clear();await db.messages.clear();await db.characters.bulkPut(data.characters);await db.chats.bulkPut(data.chats);await db.messages.bulkPut(data.messages);if(data.settings)await db.settings.put({id:'main',value:data.settings});}); await refresh();setToast('Backup imported');}catch{setToast('Could not import this JSON backup');} }
  async function clearData(){ if(!confirm('Delete all characters, chats and messages from this device?'))return; await db.transaction('rw',db.characters,db.chats,db.messages,async()=>{await db.characters.clear();await db.chats.clear();await db.messages.clear();}); await db.settings.put({id:'main',value:defaultSettings}); location.reload(); }
  async function copyMessage(text:string){await navigator.clipboard?.writeText(text);setToast('Message copied');}
  async function deleteMessage(id:string){await db.messages.delete(id);await refresh();}

  const isLight=settings.theme==='light';
  return <div className={`app-shell ${isLight?'light':''} wallpaper-${settings.wallpaper}`} style={{'--message-font':`${settings.fontSize}px`} as React.CSSProperties}>
    {!activeChat ? <>
      <header className="top-header">
        <div className="header-title">{tab==='chats'?'WhatsApp':tabLabels[tab]}</div>
        <div className="header-actions">
          {tab==='chats'&&<button className="icon-btn" onClick={()=>setChatSearch(!chatSearch)} aria-label="Search"><Search/></button>}
          {tab==='updates'&&<button className="icon-btn" onClick={()=>setToast('Search updates is a placeholder')}><Search/></button>}
          <button className="icon-btn" onClick={()=>setToast('More options')}><MoreVertical/></button>
        </div>
      </header>
      {tab==='chats'&&<main className="list-page">
        {chatSearch&&<div className="search-box"><Search size={19}/><input autoFocus placeholder="Search characters or chats" value={search} onChange={e=>setSearch(e.target.value)}/><button onClick={()=>{setSearch('');setChatSearch(false)}}><X size={18}/></button></div>}
        {!chatSearch&&<div className="search-box"><Search size={20}/><input placeholder="Search or start a new chat" value={search} onChange={e=>setSearch(e.target.value)}/><button onClick={()=>setFilter(filter==='all'?'unread':'all')}><Filter size={18}/></button></div>}
        <div className="filter-row">{(['all','unread','pinned','groups'] as const).map(f=><button key={f} className={`filter-chip ${filter===f?'selected':''}`} onClick={()=>setFilter(f)}>{f==='all'?'All':f==='unread'?'Unread':f==='pinned'?'Favorites':'Groups'}</button>)}<button className="filter-chip filter-icon" onClick={()=>setShowArchived(!showArchived)}><Archive size={16}/></button></div>
        {showArchived&&<div className="section-label">Archived chats</div>}
        <div className="chat-list">{visibleChats.map(chat=><div className="chat-row-wrap" key={chat.id}>
          <button className="chat-row" onClick={()=>void openChat(chat)} onContextMenu={e=>{e.preventDefault();setMenuChat(chat.id)}} onTouchStart={()=>{const t=setTimeout(()=>setMenuChat(chat.id),650);(window as any).__pressTimer=t}} onTouchEnd={()=>clearTimeout((window as any).__pressTimer)}>
            <div className={`avatar ${chat.kind==='group'?'group-avatar':''}`}>{chat.avatar}</div>
            <div className="chat-row-main"><div className="chat-row-top"><span className="chat-name">{chat.title}</span><span className={`chat-time ${chat.unread?'unread-time':''}`}>{formatTime(chat.updatedAt)}</span></div><div className="chat-row-bottom"><span className="last-message">{messages.filter(m=>m.chatId===chat.id).at(-1)?.text??'Start a conversation'}</span><span className="chat-row-flags">{chat.pinned&&<Pin size={13}/>}{chat.muted&&<Bell size={13}/>}{chat.unread>0&&<b className="unread-badge">{chat.unread}</b>}</span></div></div>
          </button>
          {menuChat===chat.id&&<div className="context-menu"><button onClick={()=>void toggleChat(chat.id,'pinned')}><Pin size={15}/>{chat.pinned?'Unpin':'Pin'}</button><button onClick={()=>void toggleChat(chat.id,'muted')}><Bell size={15}/>{chat.muted?'Unmute':'Mute'}</button><button onClick={()=>void toggleChat(chat.id,'archived')}><Archive size={15}/>{chat.archived?'Unarchive':'Archive'}</button><button className="danger" onClick={()=>void deleteChat(chat.id)}><Trash2 size={15}/>Delete</button><button onClick={()=>setMenuChat(null)}><X size={15}/>Close</button></div>}
        </div>)}{visibleChats.length===0&&<div className="empty-state"><MessagesSquare size={42}/><p>No chats found</p></div>}</div>
        <button className="fab" onClick={()=>setShowCharacterForm(true)} aria-label="New character"><Plus/></button>
      </main>}
      {tab==='updates'&&<main className="page-content updates-page"><div className="section-heading"><h2>Status</h2><span className="lock-dot">●</span></div><div className="status-strip"><button className="status-card add-status" onClick={()=>setToast('Status creation will be added later')}><span className="status-avatar">{settings.profileAvatar}</span><b>My status</b><small>Tap to add update</small><span className="status-plus">+</span></button>{characters.slice(0,5).map((c,i)=><button className="status-card" key={c.id} onClick={()=>setToast(`${c.name}'s status is a placeholder`)}><span className={`status-avatar ring ring-${i%3}`}>{c.avatar}</span><b>{c.name}</b><small>{i%2?'Today, 09:42':'Today, 08:15'}</small></button>)}</div><h2 className="section-heading channels-heading">Channels</h2><p className="subtle">Follow updates from your favorite fictional worlds.</p>{['The Multiverse Bulletin','Anime Watchlist','Game World News'].map((name,i)=><div className="channel-row" key={name}><div className="channel-avatar">{['🌌','🎴','🎮'][i]}</div><div><b>{name}</b><p>Placeholder channel update · Today</p></div><span className="channel-time">{['17:02','15:27','14:33'][i]}</span></div>)}</main>}
      {tab==='communities'&&<main className="page-content"><div className="community-banner"><Users size={42}/><h2>Bring characters together</h2><p>Create group chats with multiple characters. Each member keeps their own personality profile.</p><button className="primary-btn" onClick={()=>setShowGroupForm(true)}><Plus size={17}/> New community group</button></div><h3 className="section-heading">Your groups</h3>{chats.filter(c=>c.kind==='group').map(c=><button className="chat-row community-chat" key={c.id} onClick={()=>void openChat(c)}><div className="avatar">{c.avatar}</div><div className="chat-row-main"><b>{c.title}</b><span className="last-message">{c.memberIds.map(id=>getCharacter(id)?.name).join(', ')}</span></div></button>)}</main>}
      {tab==='calls'&&<main className="page-content calls-page"><div className="empty-state"><div className="empty-icon"><Phone size={34}/></div><h2>No calls yet</h2><p>Voice and video calling are visual placeholders for now. No calls are placed.</p><button className="secondary-btn" onClick={()=>setTab('chats')}>Back to chats</button></div></main>}
      {tab==='you'&&<main className="page-content profile-page"><div className="profile-cover"><div className="profile-avatar">{settings.profileAvatar}</div><button className="edit-profile" onClick={()=>setShowSettings(true)}><Pencil size={16}/></button><h2>{settings.profileName}</h2><p>{settings.profileAbout}</p></div><div className="profile-menu">{[{icon:<Sparkles/>,title:'Character library',sub:`${characters.length} characters`,action:()=>setShowCharacterForm(true)},{icon:<Settings/>,title:'Settings',sub:'Theme, wallpaper, backup and more',action:()=>setShowSettings(true)},{icon:<BookOpen/>,title:'About',sub:'Private, local-first character messenger',action:()=>setToast('Version 1.0.0 · Mock AI only')}].map(item=><button className="profile-menu-row" key={item.title} onClick={item.action}><span className="menu-icon">{item.icon}</span><span><b>{item.title}</b><small>{item.sub}</small></span></button>)}</div><div className="character-library"><div className="section-heading"><h3>Your characters</h3><button className="text-action" onClick={()=>setShowCharacterForm(true)}>Add new</button></div>{characters.map(c=><div className="character-row" key={c.id}><span className="avatar">{c.avatar}</span><span className="character-row-info"><b>{c.name}</b><small>{c.source} · {c.sourceType}</small></span><button className="icon-btn small" onClick={()=>{setEditingCharacter(c);setShowCharacterForm(true)}}><Pencil size={17}/></button><button className="icon-btn small" onClick={()=>void deleteCharacter(c.id)}><Trash2 size={17}/></button></div>)}</div></main>}
      <nav className="bottom-nav">{(['chats','updates','communities','calls','you'] as Tab[]).map(t=><button key={t} className={`nav-item ${tab===t?'active':''}`} onClick={()=>{setTab(t);setSearch('');setFilter('all')}}><span className="nav-icon">{t==='chats'?<MessageCircle/>:t==='updates'?<span className="updates-icon"><MessageCircle/><i/></span>:t==='communities'?<Users/>:t==='calls'?<Phone/>:<span className="nav-profile">{settings.profileAvatar}</span>}{t==='chats'&&unreadTotal>0&&<b className="nav-badge">{unreadTotal}</b>}</span><span>{tabLabels[t]}</span></button>)}</nav>
    </>:<>
      <header className="chat-header"><button className="icon-btn" onClick={()=>{setActiveChat(null);setShowChatInfo(false)}}><ArrowLeft/></button><button className="chat-header-person" onClick={()=>setShowChatInfo(true)}><span className="avatar">{currentChat?.avatar}</span><span><b>{currentChat?.title}</b><small>{typing?'typing…':currentChat?.kind==='group'?`${currentChat.memberIds.length} members`:'online'}</small></span></button><button className="icon-btn" onClick={()=>setToast('Video calls are not enabled')}><Video/></button><button className="icon-btn" onClick={()=>setToast('Calls are not enabled')}><Phone/></button><button className="icon-btn" onClick={()=>setShowChatInfo(true)}><MoreVertical/></button></header>
      <main className="conversation" style={{fontSize:`${settings.fontSize}px`}}>
        <div className="encryption-note"><span>🔒</span> Your chat history is stored on this device. Recent context is sent to OpenAI when you request a reply.</div>
        {currentMessages.map((m,i)=>{const previous=currentMessages[i-1];const showDate=!previous||new Date(previous.createdAt).toDateString()!==new Date(m.createdAt).toDateString();return <div key={m.id}>{showDate&&<div className="date-separator"><span>{new Date(m.createdAt).toLocaleDateString([], {day:'numeric',month:'short',year:'numeric'})}</span></div>}<div className={`message-line ${m.senderId==='me'?'mine':'theirs'}`}>
          {m.senderId!=='me'&&currentChat?.kind==='group'&&<small className="sender-label">{m.senderName}</small>}
          <div className="message-bubble">{m.replyTo&&<div className="reply-preview">Replying to a message</div>}<p>{m.text}</p><div className="message-meta"><time>{formatTime(m.createdAt)}</time>{m.senderId==='me'&&<CheckCheck size={14} className="read-tick"/>}<button onClick={()=>setReplyTo(m)} title="Reply"><MessageCircle size={13}/></button><button onClick={()=>void copyMessage(m.text)} title="Copy"><Copy size={13}/></button><button onClick={()=>void deleteMessage(m.id)} title="Delete"><Trash2 size={13}/></button></div></div>
        </div></div>})}
        {typing&&<div className="message-line theirs"><div className="typing-bubble"><i/><i/><i/></div></div>}<div ref={bottomRef}/>
      </main>
      <div className="composer-wrap">{replyTo&&<div className="replying-bar"><span><b>Replying to {replyTo.senderName}</b><small>{replyTo.text}</small></span><button onClick={()=>setReplyTo(null)}><X size={18}/></button></div>}<form className="composer" onSubmit={e=>{e.preventDefault();void sendMessage()}}><button type="button" className="composer-icon" onClick={()=>setToast('Emoji picker placeholder')}><Smile/></button><input ref={inputRef} value={draft} onChange={e=>setDraft(e.target.value)} placeholder="Message"/><button type="button" className="composer-icon" onClick={()=>setToast('Attachments are not enabled yet')}><Paperclip/></button><button type="button" className="composer-icon camera" onClick={()=>setToast('Camera is not enabled yet')}><Image/></button><button className="send-button" type="submit" disabled={!draft.trim()}>{draft.trim()?<Send/>:<Mic/>}</button></form></div>
      {showChatInfo&&<div className="modal-backdrop" onClick={()=>setShowChatInfo(false)}><div className="modal chat-info-modal" onClick={e=>e.stopPropagation()}><button className="modal-close" onClick={()=>setShowChatInfo(false)}><X/></button><div className="big-avatar">{currentChat?.avatar}</div><h2>{currentChat?.title}</h2><p className="subtle">{currentChat?.kind==='group'?'Group conversation':'Character profile'}</p>{currentChat?.memberIds.map(id=>getCharacter(id)).filter(Boolean).map(c=><div className="info-character" key={c!.id}><b>{c!.name}</b><p>{c!.personality}</p><small>{c!.source} · {c!.sourceType}</small></div>)}<button className="secondary-btn full" onClick={()=>{const c=getCharacter(currentChat?.memberIds[0]??'');if(c){setEditingCharacter(c);setShowCharacterForm(true);setShowChatInfo(false)}}}>Edit character profile</button></div></div>}
    </>}
    {showCharacterForm&&<CharacterModal initial={editingCharacter} onClose={()=>{setShowCharacterForm(false);setEditingCharacter(null)}} onSave={createCharacter}/>}
    {showGroupForm&&<GroupModal characters={characters} onClose={()=>setShowGroupForm(false)} onCreate={createGroup}/>}
    {showSettings&&<SettingsModal settings={settings} onClose={()=>setShowSettings(false)} onSave={saveSettings} onExport={exportData} onImport={importData} onClear={clearData}/>}
    {toast&&<div className="toast">{toast}</div>}
  </div>;
}

function CharacterModal({initial,onClose,onSave}:{initial:Character|null,onClose:()=>void,onSave:(data:Omit<Character,'id'|'createdAt'>,id?:string)=>void}){
  const [name,setName]=useState(initial?.name??'');const [avatar,setAvatar]=useState(initial?.avatar??'✨');const [source,setSource]=useState(initial?.source??'');const [sourceType,setSourceType]=useState<Character['sourceType']>(initial?.sourceType??'Anime');const [personality,setPersonality]=useState(initial?.personality??'');const [speakingStyle,setSpeakingStyle]=useState(initial?.speakingStyle??'');const [backstory,setBackstory]=useState(initial?.backstory??'');const [greeting,setGreeting]=useState(initial?.greeting??'');const [examples,setExamples]=useState(initial?.examples.join('\n')??'');
  return <div className="modal-backdrop"><form className="modal form-modal" onSubmit={e=>{e.preventDefault();onSave({name,avatar,source,sourceType,personality,speakingStyle,backstory,greeting,examples:examples.split('\n').filter(Boolean)},initial?.id)}}><div className="modal-heading"><h2>{initial?'Edit character':'New character'}</h2><button type="button" onClick={onClose}><X/></button></div><div className="form-grid"><label>Name<input required value={name} onChange={e=>setName(e.target.value)} placeholder="Character name"/></label><label>Avatar (emoji or text)<input value={avatar} onChange={e=>setAvatar(e.target.value)} maxLength={8}/></label><label>Source title<input value={source} onChange={e=>setSource(e.target.value)} placeholder="Anime, game or novel"/></label><label>Source type<select value={sourceType} onChange={e=>setSourceType(e.target.value as Character['sourceType'])}><option>Anime</option><option>Game</option><option>Novel</option><option>Other</option></select></label><label className="span-2">Personality description<textarea required value={personality} onChange={e=>setPersonality(e.target.value)} placeholder="How does this character think and behave?"/></label><label className="span-2">Speaking style<textarea value={speakingStyle} onChange={e=>setSpeakingStyle(e.target.value)} placeholder="Tone, vocabulary, sentence length…"/></label><label className="span-2">Backstory<textarea value={backstory} onChange={e=>setBackstory(e.target.value)}/></label><label className="span-2">Greeting message<textarea value={greeting} onChange={e=>setGreeting(e.target.value)}/></label><label className="span-2">Example dialogue (one per line)<textarea value={examples} onChange={e=>setExamples(e.target.value)}/></label></div><div className="modal-actions"><button type="button" className="secondary-btn" onClick={onClose}>Cancel</button><button className="primary-btn" type="submit">Save character</button></div></form></div>;
}
function GroupModal({characters,onClose,onCreate}:{characters:Character[],onClose:()=>void,onCreate:(name:string,ids:string[])=>void}){const [name,setName]=useState('');const [ids,setIds]=useState<string[]>([]);return <div className="modal-backdrop"><form className="modal" onSubmit={e=>{e.preventDefault();onCreate(name,ids)}}><div className="modal-heading"><h2>Create group</h2><button type="button" onClick={onClose}><X/></button></div><label>Group name<input required value={name} onChange={e=>setName(e.target.value)} placeholder="e.g. The Adventurers"/></label><p className="field-title">Choose at least two characters</p><div className="member-picker">{characters.map(c=><label className="member-option" key={c.id}><input type="checkbox" checked={ids.includes(c.id)} onChange={e=>setIds(e.target.checked?[...ids,c.id]:ids.filter(x=>x!==c.id))}/><span className="avatar">{c.avatar}</span><span>{c.name}</span></label>)}</div><div className="modal-actions"><button type="button" className="secondary-btn" onClick={onClose}>Cancel</button><button className="primary-btn" disabled={ids.length<2}>Create group</button></div></form></div>}
function SettingsModal({settings,onClose,onSave,onExport,onImport,onClear}:{settings:AppSettings,onClose:()=>void,onSave:(s:AppSettings)=>void,onExport:()=>void,onImport:(f:File)=>void,onClear:()=>void}){const [s,setS]=useState(settings);const fileRef=useRef<HTMLInputElement>(null);const update=(key:keyof AppSettings,value:any)=>setS(old=>({...old,[key]:value}));return <div className="modal-backdrop"><div className="modal settings-modal"><div className="modal-heading"><h2>Settings</h2><button onClick={onClose}><X/></button></div><div className="settings-section"><h3>Appearance</h3><label className="setting-row"><span><b>Theme</b><small>Choose your app appearance</small></span><select value={s.theme} onChange={e=>update('theme',e.target.value)}><option value="dark">Dark</option><option value="light">Light</option></select></label><label className="setting-row"><span><b>Chat wallpaper</b><small>Conversation background</small></span><select value={s.wallpaper} onChange={e=>update('wallpaper',e.target.value)}><option value="doodles">WhatsApp-style doodles</option><option value="plain">Plain</option><option value="leaves">Forest</option></select></label><label className="setting-row"><span><b>Message font size</b><small>{s.fontSize}px</small></span><input type="range" min="13" max="21" value={s.fontSize} onChange={e=>update('fontSize',Number(e.target.value))}/></label></div><div className="settings-section"><h3>Profile</h3><label className="setting-row"><span><b>Name</b></span><input className="inline-setting" value={s.profileName} onChange={e=>update('profileName',e.target.value)}/></label><label className="setting-row"><span><b>About</b></span><input className="inline-setting" value={s.profileAbout} onChange={e=>update('profileAbout',e.target.value)}/></label><label className="setting-row"><span><b>Avatar</b></span><input className="inline-setting avatar-input" value={s.profileAvatar} onChange={e=>update('profileAvatar',e.target.value)} maxLength={8}/></label></div><div className="settings-section"><h3>Preferences</h3><label className="setting-row"><span><b>Notifications</b><small>Local notification preference (not yet wired)</small></span><input type="checkbox" checked={s.notifications} onChange={e=>update('notifications',e.target.checked)}/></label><label className="setting-row"><span><b>Language</b></span><select value={s.language} onChange={e=>update('language',e.target.value)}><option value="en">English</option><option value="tr">Türkçe</option></select></label></div><div className="settings-section"><h3>AI provider</h3><div className="disabled-provider"><Sparkles size={19}/><span><b>OpenAI · Server connection</b><small>Replies use the OpenAI Responses API through a protected Netlify Function. The API key stays on the server, not in this browser.</small></span><span className="disabled-pill">Configure</span></div></div><div className="settings-section"><h3>Data and privacy</h3><div className="data-actions"><button className="secondary-btn" onClick={onExport}><Download size={16}/> Export JSON</button><button className="secondary-btn" onClick={()=>fileRef.current?.click()}><Upload size={16}/> Import JSON</button><input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={e=>{if(e.target.files?.[0])onImport(e.target.files[0]);e.currentTarget.value=''}}/><button className="danger-btn" onClick={onClear}><Trash2 size={16}/> Clear all data</button></div><p className="privacy-note">Your characters and conversations are stored in this browser's IndexedDB. Clearing browser site data will also remove them. Export a backup to keep a copy.</p></div><div className="modal-actions"><button className="secondary-btn" onClick={onClose}>Close</button><button className="primary-btn" onClick={()=>{onSave(s);onClose()}}>Save settings</button></div></div></div>}
