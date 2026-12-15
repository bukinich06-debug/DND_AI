export interface IToolContext {
  campaignId: string;
  npcId?: string;
  playerId?: string;
  locationId?: string;
  playerHereId?: string;
  encounterId?: string;
  monsterInstanceId?: string;
  playerAction?: string;
  declaredMove?: boolean;
  passedCheck?: {
    skill: string;
    knowledgeId: string | null;
    passed: boolean;
  };
}

export interface ILlmTool {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  execute: (args: unknown, ctx: IToolContext) => Promise<unknown>;
}
