export type Theme = 'dark' | 'light';
export interface Character {
  id: string; name: string; avatar: string; source: string; sourceType: 'Anime'|'Game'|'Novel'|'Other';
  personality: string; speakingStyle: string; backstory: string; greeting: string; examples: string[]; createdAt: number;
}
export interface Chat {
  id: string; title: string; avatar: string; kind: 'private'|'group'; memberIds: string[];
  pinned: boolean; muted: boolean; archived: boolean; unread: number; updatedAt: number; memorySummary?: string;
}
export interface Message {
  id: string; chatId: string; senderId: string; senderName: string; text: string;
  createdAt: number; status: 'sent'|'delivered'|'read'; replyTo?: string;
}
export interface AppSettings { theme: Theme; wallpaper: 'doodles'|'plain'|'leaves'; fontSize: number; notifications: boolean; language: 'en'|'tr'; profileName: string; profileAbout: string; profileAvatar: string; }
