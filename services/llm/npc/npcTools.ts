import { addNpcMemoryTool } from '@/services/llm/tools/addNpcMemoryTool';
import { addPlayerConditionTool } from '@/services/llm/tools/addPlayerConditionTool';
import { giveNpcItemToPlayerTool } from '@/services/llm/tools/giveNpcItemToPlayerTool';
import { getCoinsTool } from '@/services/llm/tools/getCoinsTool';
import { getNpcKnowledgeTool } from '@/services/llm/tools/getNpcKnowledgeTool';
import { getNpcRelationTool } from '@/services/llm/tools/getNpcRelationTool';
import { getPlayerConditionsTool } from '@/services/llm/tools/getPlayerConditionsTool';
import { getPlayerProficienciesTool } from '@/services/llm/tools/getPlayerProficienciesTool';
import { improveNpcRelationTool } from '@/services/llm/tools/improveNpcRelationTool';
import { listNpcKnowledgeTool } from '@/services/llm/tools/listNpcKnowledgeTool';
import { listNpcMemoriesTool } from '@/services/llm/tools/listNpcMemoriesTool';
import { removePlayerConditionTool } from '@/services/llm/tools/removePlayerConditionTool';
import { scheduleMeetingTool } from '@/services/llm/tools/scheduleMeetingTool';
import { searchPlayerItemsTool } from '@/services/llm/tools/searchPlayerItemsTool';
import { transferCoinsTool } from '@/services/llm/tools/transferCoinsTool';
import type { ILlmTool } from '@/services/llm/tools/types';
import { updateQuestStatusTool } from '@/services/llm/tools/updateQuestStatusTool';
import { worsenNpcRelationTool } from '@/services/llm/tools/worsenNpcRelationTool';

export const npcTools: ILlmTool[] = [
  getCoinsTool,
  transferCoinsTool,
  giveNpcItemToPlayerTool,
  searchPlayerItemsTool,
  getPlayerProficienciesTool,
  getPlayerConditionsTool,
  addPlayerConditionTool,
  removePlayerConditionTool,
  getNpcRelationTool,
  improveNpcRelationTool,
  worsenNpcRelationTool,
  listNpcMemoriesTool,
  addNpcMemoryTool,
  listNpcKnowledgeTool,
  getNpcKnowledgeTool,
  scheduleMeetingTool,
  updateQuestStatusTool,
];

export const npcToolByName = new Map(npcTools.map((tool) => [tool.name, tool]));
