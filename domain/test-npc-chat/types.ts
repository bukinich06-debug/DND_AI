import type { KnowledgeReveal, MemoryKind } from '@/domain/shared';

export interface ITestNpcChatKnowledge {
  title: string;
  content: string;
  reveal: KnowledgeReveal;
  skillHint: string | null;
  dc: number | null;
}

export interface ITestNpcChatMemory {
  summary: string;
  kind: MemoryKind;
  importance: number;
}

export interface ITestNpcChatExtraLocation {
  id: string;
  name: string;
  kind: string;
  summary: string;
  description: string;
  features: string;
  tags: string[];
}

export interface ITestNpcChatExtraNpc {
  id: string;
  name: string;
  title: string | null;
  appearance: string;
  personality: string;
  speech: string;
  habits: string;
  attitude: string | null;
  acquaintanceNote: string | null;
}

export interface ITestNpcChatPreset {
  id: string;
  title: string;
  description: string;
  npcName: string;
  npcRole: string;
  initialRelation: number;
  suggestedPrompts: string[];
  appearance: string;
  personality: string;
  speech: string;
  habits: string;
  attitude: string | null;
  shopSpecialtyKey: string | null;
  playerCoinsCp: number;
  knowledge: ITestNpcChatKnowledge[];
  memories: ITestNpcChatMemory[];
  extraLocations: ITestNpcChatExtraLocation[];
  extraNpcs: ITestNpcChatExtraNpc[];
}

export interface ITestNpcChatPresetListItem {
  id: string;
  title: string;
  description: string;
  npcName: string;
  npcRole: string;
  initialRelation: number;
  suggestedPrompts: string[];
}

export interface ITestNpcChatScenariosResult {
  presets: ITestNpcChatPresetListItem[];
}

export interface ITestNpcChatStateNpc {
  id: string;
  name: string;
  role: string | null;
  personality: string;
  appearance: string;
  shopSpecialtyKey: string | null;
}

export interface ITestNpcChatStatePlayer {
  id: string;
  name: string;
  coins: number;
}

export interface ITestNpcChatStateRelation {
  score: number;
  stance: string;
  notes: string | null;
  npcId: string;
  playerId: string;
}

export interface ITestNpcChatStateKnowledge {
  id: string;
  topic: string;
  visibility: string;
  skill: string | null;
  dc: number | null;
  content: string;
}

export interface ITestNpcChatStateMemory {
  id: string;
  summary: string;
  importance: number;
  createdAt: string | null;
}

export interface ITestNpcChatState {
  npc: ITestNpcChatStateNpc;
  player: ITestNpcChatStatePlayer;
  relation: ITestNpcChatStateRelation | null;
  knowledge: ITestNpcChatStateKnowledge[];
  memories: ITestNpcChatStateMemory[];
}
