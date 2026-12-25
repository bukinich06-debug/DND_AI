import type { ICoins } from '@/domain/coins';
import type { RelationStance } from '@/domain/npc';
import type { KnowledgeReveal, MemoryKind } from '@/domain/shared';

export interface INpcChatPreset {
  id: string;
  title: string;
  description: string;
  initialRelation: number;
  suggestedPrompts: string[];
  npc: {
    name: string;
    role: string;
    appearance: string;
    personality: string;
    speech: string;
    habits: string;
    attitude: string;
    shopSpecialtyKey: string | null;
    /** Ориентир по манере речи и темпу (тон и ритм, без цитат и отсылок). */
    voiceReference?: string;
    /** 2–3 коротких примера живых реплик NPC. */
    sampleReplies?: string[];
    /** Сиюминутная бытовая забота прямо сейчас. */
    currentConcern?: string;
    /** Личные симпатии, неприязни и предвзятости. */
    biases?: string;
  };
  knowledge: Array<{
    title: string;
    content: string;
    reveal: KnowledgeReveal;
    skillHint: string | null;
    dc: number | null;
  }>;
  memories: Array<{
    summary: string;
    kind: MemoryKind;
    importance: number;
    aboutPlayer: boolean;
  }>;
}

export interface INpcChatPresetsResult {
  presets: Array<{
    id: string;
    title: string;
    description: string;
    npcName: string;
    npcRole: string;
    initialRelation: number;
    suggestedPrompts: string[];
  }>;
}

export interface INpcChatTestState {
  npc: {
    id: string;
    name: string;
    role: string | null;
    personality: string | null;
    appearance: string | null;
    shopSpecialtyKey: string | null;
    coins: ICoins;
  };
  player: { id: string; name: string; coins: ICoins };
  relation: { score: number; stance: RelationStance; notes: string | null } | null;
  knowledge: Array<{
    id: string;
    topic: string;
    visibility: KnowledgeReveal;
    skill: string | null;
    dc: number | null;
    content: string;
  }>;
  memories: Array<{
    id: string;
    summary: string;
    importance: number | null;
    createdAt: string;
  }>;
}

export interface INpcChatResetResult {
  presetId: string;
  campaignId: string;
  playerId: string;
  npcId: string;
  state: INpcChatTestState;
}

export interface INpcChatHooksResult {
  turn: {
    turnId: string;
    status: 'running' | 'done' | 'failed';
    entries: Array<{
      hook: string;
      status: string;
      startedAt?: string;
      finishedAt?: string;
      durationMs?: number;
      result?: unknown;
      error?: string;
    }>;
  } | null;
}
