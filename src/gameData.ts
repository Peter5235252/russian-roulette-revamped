import { Difficulty, GameBranch, ItemType } from './types';

export type ItemRarity = 'COMMON' | 'UNCOMMON' | 'RARE' | 'EXOTIC';

export interface ItemInfo {
  type: ItemType;
  name: string;
  icon: string;
  rarity: ItemRarity;
  basePrice: number;
  description: string;
}

export const ITEM_METADATA: Record<ItemType, ItemInfo> = {
  MIRROR: {
    type: 'MIRROR',
    name: 'MIRROR',
    icon: '🔍',
    rarity: 'COMMON',
    basePrice: 10,
    description: 'Peer into the chamber. See the truth before the trigger.',
  },
  PLIERS: {
    type: 'PLIERS',
    name: 'PLIERS',
    icon: '🔧',
    rarity: 'COMMON',
    basePrice: 15,
    description: 'Pry out the current shell. The chamber will be empty. Leaves you bleeding.',
  },
  WHISKEY: {
    type: 'WHISKEY',
    name: 'WHISKEY',
    icon: '🥃',
    rarity: 'COMMON',
    basePrice: 15,
    description: 'Numb the pain. Restores a small amount of vitality, blurs the mind.',
  },
  TOURNIQUET: {
    type: 'TOURNIQUET',
    name: 'TOURNIQUET',
    icon: '🩸',
    rarity: 'UNCOMMON',
    basePrice: 20,
    description: 'Stem the flow. Reduces damage from the next live round by half.',
  },
  CIGARETTE: {
    type: 'CIGARETTE',
    name: 'CIGARETTE',
    icon: '🚬',
    rarity: 'UNCOMMON',
    basePrice: 25,
    description: 'Calms nicotine cravings & steady nerves. Reduces damage taken by 30 HP for 20 seconds.',
  },
  SCALPEL: {
    type: 'SCALPEL',
    name: 'SCALPEL',
    icon: '🔪',
    rarity: 'UNCOMMON',
    basePrice: 35,
    description: 'Surgical precision. Doubles the damage of your next shot.',
  },
  DEFIBRILLATOR: {
    type: 'DEFIBRILLATOR',
    name: 'DEFIBRILLATOR',
    icon: '⚡',
    rarity: 'RARE',
    basePrice: 50,
    description: 'A violent jolt. Restores 40 HP, but permanently burns 10 Max HP.',
  },
  PENTAGRAM: {
    type: 'PENTAGRAM',
    name: 'PENTAGRAM',
    icon: '⛧',
    rarity: 'RARE',
    basePrice: 55,
    description: 'Dark bargain. Swap your health percentage with the Dealer.',
  },
  RAZORBLADE: {
    type: 'RAZORBLADE',
    name: 'RUSTY RAZORBLADE',
    icon: '🪒',
    rarity: 'EXOTIC',
    basePrice: 60,
    description: 'Flawless visceral self-mutilation. Deals 10 damage to yourself. If the chamber is a blank, it becomes LIVE. If already LIVE, its damage is doubled!',
  },
  SYRINGE: {
    type: 'SYRINGE',
    name: 'SYRINGE',
    icon: '💉',
    rarity: 'EXOTIC',
    basePrice: 75,
    description: 'Adrenaline booster. Slam into your chest to instantly restore 50 HP.',
  },
  MEDKIT: {
    type: 'MEDKIT',
    name: 'FIRST AID MEDKIT',
    icon: '🚑',
    rarity: 'EXOTIC',
    basePrice: 150,
    description: 'Advanced medical supplies. Fully restores health to maximum.',
  },
};

export const ITEM_DESCRIPTIONS: Record<string, string> = Object.fromEntries(
  Object.entries(ITEM_METADATA).map(([key, val]) => [key, val.description])
);

export const DIFFICULTY_PRICE_MULTIPLIERS: Record<Difficulty, number> = {
  NORMAL: 1.0,
  HARD: 1.25,
  VERY_HARD: 1.45,
  NIGHTMARE: 1.55,
};

export function getItemPrice(item: ItemType, difficulty: Difficulty = 'NORMAL'): number {
  const info = ITEM_METADATA[item];
  const base = info ? info.basePrice : 20;
  const mult = DIFFICULTY_PRICE_MULTIPLIERS[difficulty] || 1.0;
  return Math.round(base * mult);
}

export function getRarityBadgeClasses(rarity: ItemRarity): string {
  switch (rarity) {
    case 'COMMON':
      return 'text-emerald-400 border-emerald-800/80 bg-emerald-950/40';
    case 'UNCOMMON':
      return 'text-sky-400 border-sky-800/80 bg-sky-950/40';
    case 'RARE':
      return 'text-amber-400 border-amber-800/80 bg-amber-950/40';
    case 'EXOTIC':
      return 'text-fuchsia-400 border-fuchsia-800/80 bg-fuchsia-950/40';
    default:
      return 'text-emerald-400 border-emerald-800/80 bg-emerald-950/40';
  }
}

export function getRarityTagHtml(rarity: ItemRarity): string {
  const badgeClass = getRarityBadgeClasses(rarity);
  return `<span class="inline-block text-[8px] font-mono font-bold uppercase px-1.5 py-0.5 border rounded ml-1.5 tracking-wider align-middle ${badgeClass}">${rarity}</span>`;
}

export interface RarityWeights {
  COMMON: number;
  UNCOMMON: number;
  RARE: number;
  EXOTIC: number;
}

export const PLAYER_DROP_WEIGHTS: Record<Difficulty, RarityWeights> = {
  NORMAL: { COMMON: 45, UNCOMMON: 35, RARE: 15, EXOTIC: 5 },
  HARD: { COMMON: 52, UNCOMMON: 30, RARE: 13, EXOTIC: 5 },
  VERY_HARD: { COMMON: 56, UNCOMMON: 27, RARE: 12, EXOTIC: 5 },
  NIGHTMARE: { COMMON: 54, UNCOMMON: 28, RARE: 13, EXOTIC: 5 },
};

export const DEALER_DROP_WEIGHTS: Record<Difficulty, RarityWeights> = {
  NORMAL: { COMMON: 58, UNCOMMON: 30, RARE: 9, EXOTIC: 3 },
  HARD: { COMMON: 45, UNCOMMON: 34, RARE: 15, EXOTIC: 6 },
  VERY_HARD: { COMMON: 38, UNCOMMON: 35, RARE: 18, EXOTIC: 9 },
  NIGHTMARE: { COMMON: 34, UNCOMMON: 34, RARE: 22, EXOTIC: 10 },
};

export function getRandomItemsByDifficulty(
  count: number,
  difficulty: Difficulty = 'NORMAL',
  recipient: 'player' | 'dealer' = 'player',
  branch: GameBranch = 'REVAMPED'
): ItemType[] {
  const weights = recipient === 'player'
    ? PLAYER_DROP_WEIGHTS[difficulty]
    : DEALER_DROP_WEIGHTS[difficulty];

  const commonItems: ItemType[] = ['MIRROR', 'PLIERS', 'WHISKEY'];
  const uncommonItems: ItemType[] = branch === 'CLASSIC' ? ['TOURNIQUET', 'CIGARETTE'] : ['TOURNIQUET', 'CIGARETTE', 'SCALPEL'];
  const rareItems: ItemType[] = ['PENTAGRAM', 'DEFIBRILLATOR'];
  const exoticItems: ItemType[] = ['SYRINGE', 'RAZORBLADE', 'MEDKIT'];

  const result: ItemType[] = [];

  for (let i = 0; i < count; i++) {
    const roll = Math.random() * 100;
    let pool: ItemType[];

    if (roll < weights.COMMON) {
      pool = commonItems;
    } else if (roll < weights.COMMON + weights.UNCOMMON) {
      pool = uncommonItems;
    } else if (roll < weights.COMMON + weights.UNCOMMON + weights.RARE) {
      pool = rareItems;
    } else {
      pool = exoticItems;
    }

    const picked = pool[Math.floor(Math.random() * pool.length)];
    result.push(picked);
  }

  return result;
}

export const DEADLY_QUOTES = [
  "Click or bang.",
  "Spin it.",
  "Blood is just fuel.",
  "One contains the void.",
  "Your hands are shaking.",
  "Do not hesitate.",
  "Stop overthinking."
];

export interface SubtitleCue {
  speaker: string;
  text: string;
  durationMs?: number;
}

export const EXPLORATION_LORE_CUES: Record<string, SubtitleCue[]> = {
  SPAWN: [
    {
      speaker: 'YOU',
      text: "Dock shipment came up three bricks short. His runners vanished, and now my name's on the ledger.",
      durationMs: 4200,
    },
    {
      speaker: 'YOU',
      text: "He's holed up behind the steel door in the back. Survive his table, take the cash, and get out before the heat closes in.",
      durationMs: 4800,
    },
  ],
  CORRIDOR_ENTRY: [
    {
      speaker: 'ENFORCER',
      text: "End of the hall. Heavy steel door. Don't keep him waiting—he's already in a foul mood.",
      durationMs: 3800,
    },
  ],
  DOOR_OPENED: [
    {
      speaker: 'THE DEALER',
      text: "Shut that iron behind you. Sit down before your knees give out.",
      durationMs: 3600,
    },
  ],
  SEATED_INTRO: [
    {
      speaker: 'THE DEALER',
      text: "Short three keys and you still had the nerve to walk in here. Sixty grand's sitting open in that case—earn your pulse or bleed on my floor.",
      durationMs: 4600,
    },
  ],
};

export const CLUB_NPC_LINES: Record<string, SubtitleCue[]> = {
  LOOKOUT: [
    { speaker: 'LOOKOUT', text: "Keep your head down. Word is somebody skimmed half a brick off tonight's run." },
    { speaker: 'LOOKOUT', text: "Two streets over, unmarked cruisers already swept the alley. Settle up fast." },
  ],
  BARTENDER: [
    { speaker: 'BARTENDER', text: "The last runner who tried talking his way out never made it past the VIP pillar." },
    { speaker: 'BARTENDER', text: "Keep walking past the dancefloor. Red light in the back corner." },
  ],
  HUSTLER: [
    { speaker: 'HUSTLER', text: "Saw his crew pack sixty grand into a black case back there. Heavy stakes tonight." },
    { speaker: 'HUSTLER', text: "No one hears a .38 through twelve thousand watts of sub-bass." },
  ],
  ENFORCER: [
    { speaker: 'ENFORCER', text: "Back hallway, heavy steel door. Hands where I can see them." },
    { speaker: 'ENFORCER', text: "You owe him product or blood. Either way, you're playing." },
  ],
  PATRON: [
    { speaker: 'PATRON', text: "Don't stare at me, man. Keep moving." },
    { speaker: 'PATRON', text: "Lights are burning my eyes out. Get off the floor if you aren't buying." },
    { speaker: 'PATRON', text: "Heard shots from that back room last month. Management just turned the bass up." },
  ],
};

export const ROULETTE_DIALOGUE = {
  LOAD_CYLINDER: [
    "Look closely, genius. Real brass, empty steel—no card tricks down here.",
    "Six holes. Keep track in that thick skull of yours if you plan on driving home.",
    "Listen to them drop in. Let's see if you can count past three with your hands shaking like that.",
  ],
  PLAYER_TURN_CLASSIC: [
    "Put the iron to your own jaw and squeeze. Talk's cheap.",
    "Pick it up, tough guy. Let's see how loud you talk with a barrel against your temple.",
    "Why're you staring at it? Pull the hammer back and pray.",
  ],
  PLAYER_TURN: [
    "Your turn, hotshot. Pick up the iron and show me what you've got.",
    "Go on—point it at me, point it at yourself. Either way you're sweating through your collar.",
    "It's sitting right in front of you. Stop stalling.",
  ],
  PLAYER_CONTINUE_SELF: [
    "Blank. Lucky bastard. Keep it pressed to your head and go again.",
    "Dry click doesn't pay your debt. Keep pulling.",
  ],
  DEALER_TURN: [
    "Slide it over. Let me show you how a real player holds steel.",
    "My turn. Sit still and watch.",
    "Hands off the oak. Let's see what scraps you left in the wheel.",
  ],
  DEALER_CONTINUE_SELF: [
    "Still breathing. Looks like your luck just ran out—I go again.",
    "Empty air. Now it gets ugly for you.",
  ],
  DEALER_THINKING: [
    "Quit breathing so loud. Let me do the math.",
    "You've got that desperate look already. Give me two seconds.",
    "Look at you twitching... let's see what's left in this drum.",
  ],
  LIVE_HIT_DEALER_SURVIVES: [
    "Ugh—cheap lead! That the best punch you've got?",
    "Graze all you want, idiot. Takes more than one slug to drop me.",
    "Keep grinning while you still have teeth. Next chamber won't miss.",
  ],
  LIVE_HIT_PLAYER_SURVIVES: [
    "Hah! Look at your shirt—half painted red already. Still want that suitcase?",
    "Eat that lead, hero. Nobody walks out of this basement clean.",
    "Told you! Look at you hunching over the table like a whipped dog.",
  ],
  PLAYER_LOW_HP_MOCK: [
    "One more graze and you're painting my concrete. Should've stayed on the docks.",
    "Look at your hands shaking. You're already half a corpse—just finish pulling the trigger.",
  ],
  BLANK_PLAYER_AT_DEALER: [
    "*Click.* Hah! Empty brass, idiot. Did you really think you'd drop me with a dead pin?",
    "You aimed right at my face and pulled air. Embarrassing.",
    "Nothing but a dry hammer. Hope you said your prayers before walking through that door.",
  ],
  BLANK_SELF_SURVIVED_PLAYER: [
    "Damn... dry primer. Not dead yet.",
    "Empty chamber. Keep breathing.",
    "Just steel on pin. Still in this chair.",
  ],
  BLANK_SELF_SURVIVED_DEALER: [
    "Hah! Told you that wasn't mine. Watch your face turn pale.",
    "Dry click. You looked so hopeful for half a second there.",
  ],
  CYLINDER_EMPTY: [
    "Six chambers wasted and you're still cluttering up my chair. Reloading.",
    "Drum's spent. Don't celebrate—I've got plenty more brass in my pocket.",
  ],
  DEALER_DYING: [
    "...You miserable bastard... take the case... my boys hear this door open, you're dead...",
    "...Alright... you earned the blood... grab the cash and run...",
  ],
  PLAYER_DYING: [
    "Clean up this idiot's mess and dump him by the docks.",
    "All that swagger for nothing. Ledger's closed.",
  ],
  PLAYER_IDLE_TAUNT: [
    "Any day now. The street doesn't wait around for cold feet.",
    "You've been staring at that drum for ten seconds. Pull it or sit there all night.",
    "Quit sweating over the felt. Either you've got nerve or you don't.",
    "My boys upstairs are getting bored. Pick up the iron.",
  ],
  ITEM_FINISH_TAUNT: [
    "Finished stalling? Put your finger back on the trigger.",
    "Won't save you. Your move.",
    "Enjoy the crutch while it lasts.",
  ],
};

export const REVAMPED_COMPLETED_KEY = 'russian_roulette_revamped_completed';

export function isRevampedCompleted(): boolean {
  try {
    return localStorage.getItem(REVAMPED_COMPLETED_KEY) === 'true';
  } catch {
    return false;
  }
}

export function markRevampedCompleted(): void {
  try {
    localStorage.setItem(REVAMPED_COMPLETED_KEY, 'true');
  } catch {}
}




