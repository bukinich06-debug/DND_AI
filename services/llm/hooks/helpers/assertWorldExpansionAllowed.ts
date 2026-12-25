import { getCampaign } from '@/services/campaign/crud/getCampaign';

/** Запрещает создание NPC и локаций из упоминаний, если у кампании выключено саморасширение мира. */
export const assertWorldExpansionAllowed = async (campaignId: string, what: 'npc' | 'location') => {
  const campaign = await getCampaign(campaignId);
  if (campaign.allowWorldExpansion) return;
  throw new Error(
    what === 'npc'
      ? 'Саморасширение мира выключено: новых NPC создавать нельзя.'
      : 'Саморасширение мира выключено: новые локации создавать нельзя.'
  );
};
