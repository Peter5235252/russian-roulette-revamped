/**
 * Line database. Compact DSL:
 *   d(text, tone?, cond?, weight?)   Dealer line
 *   p(text, tone?, cond?, weight?)   Player inner-voice line
 *   n(text, tone?, cond?, weight?)   NPC line (speaker label comes from the event role)
 *   dp(text, tone, [reply, tone], cond?, weight?)  Dealer line, then the Player answers
 *   pd(text, tone, [reply, tone], cond?, weight?)  Player line, then the Dealer answers
 *   q(speaker, text, cond?, ...followUps)           Multi-cue sequence (exploration)
 * Templates: {liveRounds} {blankRounds} {liveLeft} {blankLeft} {chambersLeft} {playerHp}
 * {dealerHp} {round} {streak} {hits} {damage} {item} {nth} {times} {cost} {secs}.
 * A line whose slots can't be filled in the current event is skipped.
 * Keep it grim, keep profanity light, no slurs.
 */
import type { Cond, DialogueEventType, FollowUp, LineDef, LineTable, Tone } from './types.ts';

type Draft = Omit<LineDef, 'id' | 'slots'>;

const mk = (speaker: string, text: string, tone: Tone, cond?: Cond, weight = 1, then?: FollowUp[]): Draft =>
  ({ speaker, text, tone, cond, weight, then });
const d = (text: string, tone: Tone = 'cold', cond?: Cond, weight = 1): Draft => mk('dealer', text, tone, cond, weight);
const p = (text: string, tone: Tone = 'neutral', cond?: Cond, weight = 1): Draft => mk('player', text, tone, cond, weight);
const n = (text: string, tone: Tone = 'neutral', cond?: Cond, weight = 1): Draft => mk('npc', text, tone, cond, weight);
const dp = (text: string, tone: Tone, reply: [string, Tone], cond?: Cond, weight = 0.6): Draft =>
  mk('dealer', text, tone, cond, weight, [{ speaker: 'player', text: reply[0], tone: reply[1] }]);
const pd = (text: string, tone: Tone, reply: [string, Tone], cond?: Cond, weight = 0.6): Draft =>
  mk('player', text, tone, cond, weight, [{ speaker: 'dealer', text: reply[0], tone: reply[1] }]);
const q = (speaker: string, text: string, cond?: Cond, ...rest: Array<[string, string]>): Draft =>
  mk(speaker, text, 'neutral', cond, 1, rest.map(([s, t]) => ({ speaker: s, text: t })));

const DEALER_SIDE: Cond = { actor: 'dealer' };
const PLAYER_SIDE: Cond = { actor: 'player' };

const DEFS: Partial<Record<DialogueEventType, Draft[]>> = {
  // ------------------------------------------------------------------ match: cylinder
  ROUND_LOADED: [
    d('Look closely, genius. Real brass, empty steel—no card tricks down here.', 'mocking'),
    d('Six holes. Keep track in that thick skull of yours if you plan on driving home.', 'cold'),
    d("Listen to them drop in. Let's see if you can count past three with your hands shaking like that.", 'mocking'),
    d('{liveRounds}, {blankRounds}. That is all the honesty you get from me tonight.', 'cold'),
    d('{liveRounds} in the drum this time. Count them again when you find the nerve.', 'cold'),
    d('Six chambers. Not one of them likes you.', 'mocking'),
    d('Hear that? That is {liveRounds} making up their minds.', 'cold'),
    d('Look at me while I load it. You will want to remember this face.', 'cold'),
    d('Slow. I want you to hear every one go in.', 'cold', { moods: ['cruel', 'confident'] }),
    d('The {round} drum already. Persistence looks good on a headstone.', 'mocking', { round: [2, 99] }),
    d('Fresh drum, same old you.', 'mocking', { round: [2, 99] }),
    d('Still on your feet? Let me fix that.', 'mocking', { round: [2, 99], moods: ['cruel', 'confident'] }),
    d('Reloading. Do not read anything into my hands. They are fine. Fine.', 'rattled', { moods: ['rattled'] }),
    d('You bled me for that. Load it, spin it, and we will see who is laughing.', 'rattled', { moods: ['rattled'], round: [2, 99] }),
    d("Clean slate, bleeding man. Don't get comfortable.", 'cold', { pHp: [0, 0.5] }),
    d('Nightmare table, runner. Nobody told you to pick this stool.', 'cold', { difficulty: ['NIGHTMARE'] }),
    d('Hard table. I only deal it to people who think they are special.', 'mocking', { difficulty: ['HARD', 'VERY_HARD'] }),
    d('Classic rules. No choices, just a barrel and a pulse.', 'cold', { branch: 'CLASSIC' }),
    p("Six holes. Three bricks. Don't think about the math.", 'fear'),
    p("Eyes on the drum. Don't let him see you counting.", 'neutral'),
    p('Every click of that cylinder is somebody I owe.', 'fear'),
    p("Okay. New drum. New odds. Same bad idea.", 'bravado'),
    p("Count the brass. Don't count on luck.", 'neutral', { round: [2, 99] }),
    pd('Load it up.', 'bravado', ['Eager. They always are, right until the click.', 'mocking'], undefined, 0.5),
  ],

  PLAYER_TURN: [
    d('Put the iron to your own jaw and squeeze. Talk is cheap.', 'cold', { branch: 'CLASSIC' }),
    d("Pick it up, tough guy. Let's see how loud you talk with a barrel against your temple.", 'mocking', { branch: 'CLASSIC' }),
    d("Why are you staring at it? Pull the hammer back and pray.", 'mocking', { branch: 'CLASSIC' }),
    d('No target to pick in this house. Just you and the chamber.', 'cold', { branch: 'CLASSIC' }),
    d('{liveRounds} in {chambersLeft}. Pull, or admit what you are.', 'mocking', { branch: 'CLASSIC' }),
    d('Muzzle to the temple, thumb on the hammer. You know the drill.', 'cold', { branch: 'CLASSIC' }),
    d("Your turn, hotshot. Pick up the iron and show me what you've got.", 'mocking', { branch: 'REVAMPED' }),
    d("Go on—point it at me, point it at yourself. Either way you're sweating through your collar.", 'mocking', { branch: 'REVAMPED' }),
    d("It's sitting right in front of you. Stop stalling.", 'cold', { branch: 'REVAMPED' }),
    d('Me or you. Choose, and live with it.', 'cold', { branch: 'REVAMPED' }),
    d('A blank on your own head keeps the turn. A live one costs double. Tempting, is it not?', 'cold', { branch: 'REVAMPED', shots: [0, 2] }),
    d('Point it where you think it hurts most.', 'mocking', { branch: 'REVAMPED' }),
    d('{playerHp} HP left in you. Spend it wisely.', 'cold', { pHp: [0, 0.6] }),
    d('The room is quiet enough to hear you swallow.', 'mocking'),
    d('Your turn. Try not to waste it.', 'cold'),
    d('Go on. ...Go on. I am not afraid of you.', 'rattled', { moods: ['rattled'] }),
    d("Pick it up. You've earned the right to be scared.", 'impressed', { moods: ['rattled', 'cold'], dHp: [0, 0.6] }),
    d('Pick it up. I would hate to bury you unspent.', 'mocking', { moods: ['cruel'] }),
    d('Quiet table. Every blank so far has been a favor. Nobody gives three.', 'cold', { blankStreak: [3, 9] }),
    d('Please. Take the gun. End this in my favor or yours.', 'desperate', { moods: ['rattled'], dHp: [0, 0.3] }),
    p("Breathe. Hands steady. It's just a gun.", 'fear'),
    p("One chamber at a time. That's all it is.", 'neutral'),
    p("Don't look at him. Look at the drum.", 'fear'),
    p('Sixty grand. Sixty grand. Sixty grand.', 'bravado'),
    p("I've walked into worse rooms. No I haven't.", 'bravado'),
    p('{playerHp} left. One bad pull and the ledger closes.', 'fear', { pHp: [0, 0.35] }),
    p('Still standing. Keep it that way.', 'relief', { blankStreak: [1, 9] }, 0.8),
    dp('Whenever you are ready.', 'cold', ['I was ready three bricks ago.', 'bravado']),
    pd('My go.', 'bravado', ['Then go.', 'cold']),
  ],

  DEALER_TURN: [
    d('Slide it over. Let me show you how a real player holds steel.', 'mocking'),
    d('My turn. Sit still and watch.', 'cold'),
    d("Hands off the oak. Let's see what scraps you left in the wheel.", 'mocking'),
    d('Easy now. I will take it from here.', 'cold'),
    d('Do not blink. I hate repeating myself.', 'cold'),
    d('Pass it back, runner. You are just warming it for me.', 'mocking'),
    d('My go. I would say do not look, but you will.', 'mocking', { moods: ['confident', 'cruel'] }),
    d('Let me see whether you left me anything worth the trouble.', 'cold', { moods: ['cold', 'confident'] }),
    d('You hit me. I noticed. I will remember it.', 'rattled', { moods: ['rattled'], dHp: [0, 0.7] }),
    d('Steady. Steady. It is only a game.', 'rattled', { moods: ['rattled'], dHp: [0, 0.4] }),
    d('{dealerHp} left in me and the drum still likes you. Enjoy that.', 'rattled', { moods: ['rattled'] }),
    d('Look at you, bleeding for me. Now it is my turn to collect.', 'mocking', { moods: ['cruel'], pHp: [0, 0.5] }),
    d('One more, maybe two. Then we will both go home. Well. One of us.', 'cold', { moods: ['cruel'], pHp: [0, 0.4] }),
    d('Nobody has lasted this long at this table in a while.', 'impressed', { shots: [4, 99], moods: ['cold', 'rattled'] }),
    p('Watch his hands. Watch his hands.', 'fear'),
    p('Breathe out. Let him have his turn.', 'neutral'),
    p('He enjoys this. That is the worst part.', 'fear', { pHp: [0, 0.6] }),
    p('Come on. Miss me. Just miss.', 'fear', { odds: [0.35, 1] }),
    p('Every turn he takes is a turn I do not.', 'neutral'),
  ],

  DEALER_THINKING: [
    d('Quit breathing so loud. Let me do the math.', 'cold'),
    d("You've got that desperate look already. Give me two seconds.", 'mocking'),
    d("Look at you twitching... let's see what's left in this drum.", 'mocking'),
    d('Hush. This is the part you will not enjoy.', 'cold'),
    d('{liveRounds} against {blankRounds}. I like those numbers. You will not.', 'cold', { moods: ['confident', 'cruel', 'cold'] }),
    d('Hmm. Let me see how scared you really are.', 'mocking'),
    d('Give me a second. I want you to sweat for it.', 'cold'),
    d('Thinking. A habit you should have tried earlier.', 'mocking'),
    d('Do not look at me. Look at the iron.', 'cold'),
    d('Hold on. I need a moment. Just a moment.', 'rattled', { moods: ['rattled'] }),
    d('The dice have been rude to me lately.', 'rattled', { moods: ['rattled'] }),
    d('One moment, runner. I am not in a hurry to be wrong.', 'cold', { odds: [0.4, 1] }),
    d('You stopped bleeding for a second. Admirable.', 'impressed', { blankStreak: [2, 9] }),
    d('Nothing left in here but my patience.', 'cold', { odds: [0, 0.2] }),
    p('Do not look away. If he blinks, you see it.', 'neutral'),
    p('Whatever he is calculating, it is not in my favor.', 'fear', { pHp: [0, 0.6] }),
    p('Count with him. Beat him to it.', 'bravado'),
  ],

  AIM: [
    d('This one is for you.', 'cold', { actor: 'dealer', target: 'player' }),
    d('Say hello to the barrel.', 'mocking', { actor: 'dealer', target: 'player' }),
    d('Hold still. It makes it easier.', 'cold', { actor: 'dealer', target: 'player' }),
    d('Right between the eyes. Do not take it personally.', 'cold', { actor: 'dealer', target: 'player', moods: ['cruel', 'confident'] }),
    d('I know this one. Smile.', 'cold', { actor: 'dealer', target: 'player', knew: 'live' }),
    d('You took a lot from me. Here is the receipt.', 'rattled', { actor: 'dealer', target: 'player', moods: ['rattled'] }),
    d('Last words? No? Good.', 'cold', { actor: 'dealer', target: 'player', pHp: [0, 0.35] }),
    d('Mine, then. Watch how it is done.', 'cold', { actor: 'dealer', target: 'dealer' }),
    d('To my health.', 'mocking', { actor: 'dealer', target: 'dealer' }),
    d('Do not bother praying for me.', 'mocking', { actor: 'dealer', target: 'dealer' }),
    d('Oh, this one is safe. Watch me.', 'cold', { actor: 'dealer', target: 'dealer', knew: 'blank' }),
    d('Bold of me, I know.', 'cold', { actor: 'dealer', target: 'dealer', moods: ['confident', 'cruel'] }),
    d('Steady. Steady... here we go.', 'desperate', { actor: 'dealer', target: 'dealer', moods: ['rattled'] }),
    p('At him. Do not flinch.', 'bravado', { actor: 'player', target: 'dealer' }, 0.7),
    p('Right at his smug face.', 'bravado', { actor: 'player', target: 'dealer' }, 0.7),
    p('Look him in the eye and pull.', 'bravado', { actor: 'player', target: 'dealer' }, 0.7),
    p('If the odds are good, point it at him.', 'neutral', { actor: 'player', target: 'dealer', odds: [0.5, 1] }, 0.7),
    p('Against my own head. Real clever.', 'fear', { actor: 'player', target: 'player' }, 0.7),
    p('Please be a blank. Please be a blank.', 'fear', { actor: 'player', target: 'player' }, 0.8),
    p('Cold iron against my temple. Hold it together.', 'fear', { actor: 'player', target: 'player' }, 0.7),
    p('Bet it on myself. I have done worse.', 'bravado', { actor: 'player', target: 'player', blankStreak: [1, 9] }, 0.7),
    p('It is a coin flip. Just a coin flip.', 'fear', { actor: 'player', odds: [0.3, 0.6] }, 0.6),
  ],

  // ------------------------------------------------------------------ match: shots
  BLANK_ON_OTHER: [
    d('*Click.* Hah! Empty brass, idiot. Did you really think you would drop me with a dead pin?', 'mocking', { actor: 'player' }),
    d('You aimed right at my face and pulled air. Embarrassing.', 'mocking', { actor: 'player' }),
    d('Nothing but a dry hammer. Hope you said your prayers before walking through that door.', 'cold', { actor: 'player' }),
    d('Blank. You look so disappointed.', 'mocking', { actor: 'player' }),
    d('Dry. And now I get to shoot back.', 'cold', { actor: 'player' }),
    d('That is the one that was supposed to save you.', 'cold', { actor: 'player', pHp: [0, 0.5] }),
    d('Click. {streak} blank in a row. The house loves you.', 'mocking', { actor: 'player', blankStreak: [3, 9] }),
    d('Lucky. I was ready for the bang.', 'rattled', { actor: 'player', moods: ['rattled'] }),
    d('I felt that one. Do not do it again.', 'rattled', { actor: 'player', moods: ['rattled'], blankStreak: [1, 9] }),
    d('You are good at this. I am almost impressed.', 'impressed', { actor: 'player', moods: ['rattled', 'cold'], dHp: [0, 0.5] }),
    d('A blank for me, a bullet for you. That is how it works.', 'cold', { actor: 'dealer', target: 'player', moods: ['cruel'] }),
    d('Blank. Lucky you. It will not happen twice.', 'cold', { actor: 'dealer' }),
    d('Dry click. You can stop praying now. Tomorrow, perhaps.', 'mocking', { actor: 'dealer' }),
    d('Nothing. Look at that face. Pure relief.', 'mocking', { actor: 'dealer' }),
    d('A blank. It happens. It will not matter.', 'cold', { actor: 'dealer', moods: ['rattled', 'cold'] }),
    p('Click. Of course. Of course it was a blank.', 'fear', { actor: 'player' }, 0.8),
    p('Dead pin. Next time I choose better.', 'neutral', { actor: 'player' }),
    p('He did not even blink.', 'fear', { actor: 'player' }, 0.8),
    p('Damn. That was my chance.', 'fear', { actor: 'player', odds: [0.35, 1] }),
    p('A blank at him. Does not hurt him, does not hurt me.', 'neutral', { actor: 'player' }, 0.8),
    p('He fired. I am still here. Breathe.', 'relief', { actor: 'dealer' }),
    p('Blank. Keep breathing.', 'relief', { actor: 'dealer' }),
    p('Click. Thank God. Thank something.', 'relief', { actor: 'dealer', pHp: [0, 0.5] }),
    p('Just air this time. Do not count on it again.', 'neutral', { actor: 'dealer' }),
  ],

  BLANK_ON_SELF: [
    d('Hah! Told you that was not mine. Watch your face turn pale.', 'mocking', { actor: 'dealer' }),
    d('Dry click. You looked so hopeful for half a second there.', 'mocking', { actor: 'dealer' }),
    d('A blank. As planned. The next one is yours.', 'cold', { actor: 'dealer' }),
    d('Nothing. I have the nerves of a statue.', 'cold', { actor: 'dealer', moods: ['confident', 'cruel'] }),
    d('{streak} blank in a row. I must have better luck than you.', 'mocking', { actor: 'dealer', blankStreak: [3, 9] }),
    d('Click. My heart skipped. Do not tell anyone.', 'rattled', { actor: 'dealer', moods: ['rattled'] }),
    d('Whew. Nothing. ...Nothing happened. Good.', 'desperate', { actor: 'dealer', moods: ['rattled'], dHp: [0, 0.4] }),
    d('Damn... dry primer. Not dead yet.', 'cold', { actor: 'dealer', dHp: [0, 0.5] }),
    d('Dry primer. Still in this chair.', 'cold', { actor: 'dealer' }),
    d('Still breathing. Take your seat.', 'cold', { actor: 'dealer' }),
    d('Empty. You dropped the shoulders a little. Do it again.', 'mocking', { actor: 'dealer' }),
    d('Blank. Lucky bastard. Keep it pressed to your head and go again.', 'mocking', { actor: 'player', branch: 'REVAMPED' }),
    d('Dry click does not pay your debt.', 'cold', { actor: 'player' }),
    d('You will not get that lucky forever.', 'cold', { actor: 'player' }),
    d('A blank on your own head. Show-off.', 'mocking', { actor: 'player', branch: 'REVAMPED' }),
    d('{streak} blank in a row. The cylinder is playing with you.', 'cold', { actor: 'player', blankStreak: [3, 9] }),
    d('Hm. You really are not afraid. Interesting.', 'impressed', { actor: 'player', moods: ['rattled', 'cold'] }),
    d('Nobody has done that three times in a row in this room.', 'impressed', { actor: 'player', blankStreak: [3, 9] }),
    d('Well, well. Now I am worried.', 'rattled', { actor: 'player', moods: ['rattled'], blankStreak: [2, 9] }),
    d('Click. And so you live to bleed another turn.', 'cold', { actor: 'player', moods: ['cruel'] }),
    p('Damn... dry primer. Not dead yet.', 'relief', { actor: 'player' }),
    p('Empty chamber. Keep breathing.', 'relief', { actor: 'player' }),
    p('Just steel on pin. Still in this chair.', 'relief', { actor: 'player' }),
    p('Blank. Blank. Okay. Okay.', 'relief', { actor: 'player', pHp: [0, 0.5] }),
    p('That was close. {liveRounds} left to dodge.', 'fear', { actor: 'player', odds: [0.4, 1] }),
    p('{streak} blanks in a row. Now do I stop or do I push?', 'bravado', { actor: 'player', blankStreak: [3, 9] }),
    p('Click. Did that really happen?', 'relief', { actor: 'player' }),
    p('Sweat in my eyes. Sweat everywhere. Still here.', 'relief', { actor: 'player', pHp: [0, 0.4] }),
    p('Easy. Nothing to it.', 'bravado', { actor: 'player', pHp: [0.7, 1] }),
    p('Like gambling with a very sharp coin.', 'bravado', { actor: 'player', blankStreak: [2, 9] }),
    pd('Not today.', 'bravado', ['Do not get cocky. The drum is not finished with you.', 'cold'], { actor: 'player' }),
    pd('That all you have?', 'bravado', ['Do not ask for more. I might oblige.', 'cold'], { actor: 'player', pHp: [0.5, 1] }),
    dp('Blank. You flinched.', 'mocking', ['I did not.', 'bravado'], { actor: 'dealer' }),
  ],

  LIVE_HIT_OTHER: [
    d('Ugh—cheap lead! That the best punch you have got?', 'rattled', { actor: 'player', moods: ['confident', 'cold', 'cruel'] }),
    d('Graze all you want, idiot. Takes more than one slug to drop me.', 'mocking', { actor: 'player', moods: ['confident', 'cruel'] }),
    d('Keep grinning while you still have teeth. Next chamber will not miss.', 'cold', { actor: 'player' }),
    d('You hit me. Good for you. Savor it.', 'cold', { actor: 'player' }),
    d('{damage} off the top. I paid more for this suit.', 'mocking', { actor: 'player', moods: ['confident', 'cruel'] }),
    d('That is blood. My blood. You are going to regret that.', 'rattled', { actor: 'player', moods: ['rattled'] }),
    d('Damn... damn. Fine. We are even. Not even close, but even.', 'rattled', { actor: 'player', moods: ['rattled'], dHp: [0, 0.6] }),
    d('Beginner luck. It does not last.', 'cold', { actor: 'player', shots: [0, 3] }),
    d('{hits} hits in a row. Fine. Show me a fourth.', 'impressed', { actor: 'player', hitStreak: [2, 9] }),
    d('Not bad. Not good either. Not dead.', 'cold', { actor: 'player', dHp: [0, 0.5] }),
    d('Hah! Look at your shirt—half painted red already. Still want that suitcase?', 'mocking', { actor: 'dealer', target: 'player' }),
    d('Eat that lead, hero. Nobody walks out of this basement clean.', 'cold', { actor: 'dealer', target: 'player', moods: ['cruel', 'confident'] }),
    d('Told you! Look at you hunching over the table like a whipped dog.', 'mocking', { actor: 'dealer', target: 'player' }),
    d('{damage} gone. {playerHp} left. Do the math, runner.', 'cold', { actor: 'dealer', target: 'player' }),
    d('That is what three bricks short sounds like.', 'cold', { actor: 'dealer', target: 'player', moods: ['cruel', 'confident'] }),
    d('One hit down. I will not get bored.', 'cold', { actor: 'dealer', target: 'player', hitStreak: [1, 1] }),
    d('Again? You really are not good at dodging.', 'mocking', { actor: 'dealer', target: 'player', hitStreak: [2, 9] }),
    d('Sorry about that. No, I am not.', 'mocking', { actor: 'dealer', target: 'player' }),
    d('A hit. It does feel good, does it not?', 'rattled', { actor: 'dealer', target: 'player', moods: ['rattled'] }),
    p('Hit! He bleeds like everyone else.', 'bravado', { actor: 'player', target: 'dealer' }),
    p('{damage} off him. Keep it coming.', 'bravado', { actor: 'player', target: 'dealer' }),
    p('That was real. That actually landed.', 'relief', { actor: 'player', target: 'dealer' }),
    p('Again. I can do it again.', 'bravado', { actor: 'player', target: 'dealer', hitStreak: [2, 9] }),
    p('He is not laughing anymore.', 'bravado', { actor: 'player', target: 'dealer', moods: ['rattled'] }),
    p('Ahh—god, that burns!', 'fear', { actor: 'dealer', target: 'player' }),
    p('Hit. I am hit. Keep your head together.', 'fear', { actor: 'dealer', target: 'player' }),
    p('Warm. Why is it warm? ...Oh.', 'fear', { actor: 'dealer', target: 'player', pHp: [0, 0.5] }),
    p('{playerHp} HP. Not done. Not done.', 'fear', { actor: 'dealer', target: 'player', pHp: [0, 0.6] }),
    pd('Is that all?', 'bravado', ['Oh, we have only started.', 'cold'], { actor: 'dealer', target: 'player', pHp: [0.5, 1] }),
    dp('You are bleeding on my floor.', 'mocking', ['Keep talking. I am counting.', 'bravado'], { actor: 'player', target: 'dealer', dHp: [0, 0.8] }),
  ],

  LIVE_HIT_SELF: [
    d('Double the pain, runner. Greedy move.', 'mocking', { actor: 'player', branch: 'REVAMPED' }),
    d('Hit yourself. Efficient. I could not have done it better.', 'mocking', { actor: 'player', branch: 'REVAMPED' }),
    d('Did that sting? It should. {damage} gone.', 'cold', { actor: 'player' }),
    d('You are doing my job for me. Keep going.', 'cold', { actor: 'player', moods: ['cruel', 'confident'] }),
    d('A live one on your own head. That is courage, or very bad math.', 'cold', { actor: 'player' }),
    d('Hm. That one hurt me to watch. Almost.', 'impressed', { actor: 'player', moods: ['rattled', 'cold'] }),
    d('I did not even have to pull the trigger.', 'mocking', { actor: 'player', moods: ['confident', 'cruel'] }),
    d('Ha. A live round in my own chamber. Looks like I misplaced a bet.', 'rattled', { actor: 'dealer', moods: ['rattled'] }),
    d('That one went through me. Fine. I am still here.', 'rattled', { actor: 'dealer' }),
    d('Not dead. Not even close. Not close enough for you.', 'cold', { actor: 'dealer' }),
    d('Burns. A reminder of why I do this.', 'cold', { actor: 'dealer', moods: ['cold', 'confident'] }),
    d('You think that was luck? I took it on purpose.', 'mocking', { actor: 'dealer', moods: ['confident', 'cruel'] }),
    p('Agh! My own—what was I thinking?', 'fear', { actor: 'player' }),
    p('{damage} off. Do not do that again.', 'fear', { actor: 'player' }),
    p('Pain. Good. That means I am alive.', 'bravado', { actor: 'player' }),
    p('That was stupid. Stupid, stupid, stupid.', 'fear', { actor: 'player', pHp: [0, 0.5] }),
    p('He shot himself. Madman.', 'neutral', { actor: 'dealer' }),
    p('So he can bleed. Good.', 'bravado', { actor: 'dealer' }),
    p('Did he mean that? He did not mean that.', 'neutral', { actor: 'dealer' }),
  ],

  TOURNIQUET_ABSORBED: [
    d('Tourniquet. Cute. It only halves the hole.', 'mocking', { actor: 'player' }),
    d('Half the damage. Half the fun.', 'mocking', { actor: 'player' }),
    d('You bought yourself a few more turns. Not many.', 'cold', { actor: 'player' }),
    d('Hm. The strap held. Do not get used to it.', 'cold', { actor: 'player' }),
    d('Strapped in and stubborn. That is the last one, right?', 'impressed', { actor: 'player', moods: ['rattled', 'cold'] }),
    d('That ought to have been a kill. Do not say thank you.', 'cold', { actor: 'player', pHp: [0, 0.4] }),
    d('Pah. The cheap trick worked. Once.', 'rattled', { actor: 'dealer', moods: ['rattled'] }),
    d('Half. Only half. I will take it.', 'cold', { actor: 'dealer' }),
    d('My strap, my rules. Thank you very much.', 'mocking', { actor: 'dealer', moods: ['confident', 'cruel'] }),
    d('You saw nothing. It is a flesh wound.', 'cold', { actor: 'dealer' }),
    p('The strap held! Half the damage, all of the relief.', 'relief', { actor: 'player' }),
    p('Tourniquet bit down. Thank God for the cheap gear.', 'relief', { actor: 'player' }),
    p('That should have been worse. It was only {damage}.', 'relief', { actor: 'player' }),
    p('{playerHp} left and I am still upright. Because of a strap.', 'relief', { actor: 'player', pHp: [0, 0.5] }),
    p('His strap held. Dammit. It was supposed to be a hit.', 'neutral', { actor: 'dealer' }),
    p('Half. Great. Hit him again, then.', 'bravado', { actor: 'dealer' }),
  ],

  LOW_HP: [
    d('One more graze and you are painting my concrete. Should have stayed on the docks.', 'cold', { actor: 'player' }),
    d("Look at your hands shaking. You are already half a corpse—just finish pulling the trigger.", 'mocking', { actor: 'player' }),
    d('{playerHp} HP. A good pulse for a bad night.', 'cold', { actor: 'player' }),
    d('You are running out of runner.', 'mocking', { actor: 'player' }),
    d('One bullet. One. You can feel it from here.', 'cold', { actor: 'player', moods: ['cruel', 'confident'] }),
    d('You stopped bleeding talk. Good. You are saving breath.', 'cold', { actor: 'player' }),
    d('Look at that. The brave one is turning gray.', 'mocking', { actor: 'player', pHp: [0, 0.25] }),
    d('There is still time to apologize, if you like.', 'mocking', { actor: 'player', pHp: [0, 0.25] }),
    d('That is not good. That is not good at all. Let me think.', 'desperate', { actor: 'dealer', moods: ['rattled'] }),
    d('{dealerHp} left. Do not get excited, runner.', 'rattled', { actor: 'dealer', moods: ['rattled'] }),
    d('You think you have me. You have a wounded animal.', 'rattled', { actor: 'dealer' }),
    d('Hm. I am hurt. I should not have let you sit down.', 'rattled', { actor: 'dealer', moods: ['rattled', 'cold'] }),
    d('I have taken worse. I have also dealt worse.', 'cold', { actor: 'dealer', moods: ['cold', 'confident', 'cruel'] }),
    d('Fine. Fine. You are better than I expected.', 'impressed', { actor: 'dealer', moods: ['rattled', 'cold'] }),
    p('{playerHp}. Come on. Hang on.', 'fear', { actor: 'player' }),
    p('Vision is going gray. Stay up.', 'fear', { actor: 'player', pHp: [0, 0.25] }),
    p('I can hear my own heartbeat. That is bad.', 'fear', { actor: 'player' }),
    p('Almost out. Almost. Find something—anything.', 'fear', { actor: 'player' }),
    p('One more and I am gone. So do not take one more.', 'bravado', { actor: 'player' }),
    p('He is bleeding too. We are two corpses at a card table.', 'bravado', { actor: 'dealer' }),
    p('{dealerHp} left in him. Almost.', 'bravado', { actor: 'dealer' }),
    p('Look at him. He is scared. Finally.', 'bravado', { actor: 'dealer', moods: ['rattled'] }),
  ],

  // ------------------------------------------------------------------ match: items
  ITEM_USED: [
    // generic repeat remarks
    d('That is your {nth} {item}. Stocking up for a funeral?', 'mocking', { actor: 'player', nth: [2, 9] }),
    d('A {nth} {item}. Do not run out before you run out.', 'cold', { actor: 'player', nth: [2, 9] }),
    d('Another {item}. You are making a habit of me.', 'mocking', { actor: 'player', nth: [2, 9] }),
    d('My {nth} {item} tonight. Take notes.', 'cold', { actor: 'dealer', nth: [2, 9] }),
    d('Yes, another {item}. I can afford it.', 'mocking', { actor: 'dealer', nth: [2, 9], moods: ['confident', 'cruel'] }),
    p('{nth} {item}. Stock is thin.', 'neutral', { actor: 'player', nth: [2, 9] }),
    p('Another {item}. It is not about luck anymore.', 'fear', { actor: 'player', nth: [2, 9], pHp: [0, 0.5] }),
    p('He is using the {item} again. Count them.', 'neutral', { actor: 'dealer', nth: [2, 9] }),
    // MIRROR
    p("Let's see what's sitting under the hammer.", 'neutral', { actor: 'player', items: ['MIRROR'] }),
    p('One look. Just one look.', 'neutral', { actor: 'player', items: ['MIRROR'] }),
    p('Show me the truth.', 'bravado', { actor: 'player', items: ['MIRROR'] }),
    d("Watch close, idiot. Let me check what's hiding in here.", 'mocking', { actor: 'dealer', items: ['MIRROR'] }),
    d('Eyes up. This part is not for you.', 'cold', { actor: 'dealer', items: ['MIRROR'] }),
    d('A little glass never hurt a gambler.', 'cold', { actor: 'dealer', items: ['MIRROR'] }),
    // PLIERS
    p('Prying this round out by hand.', 'neutral', { actor: 'player', items: ['PLIERS'] }),
    p('Out. I am not letting this one through.', 'bravado', { actor: 'player', items: ['PLIERS'] }),
    p('Hope I do not regret this.', 'fear', { actor: 'player', items: ['PLIERS'] }),
    d('Tossing this junk aside before it wastes my time.', 'cold', { actor: 'dealer', items: ['PLIERS'] }),
    d('A little housekeeping. Do not touch.', 'cold', { actor: 'dealer', items: ['PLIERS'] }),
    d('That one is mine. I would not want you to have it.', 'cold', { actor: 'dealer', items: ['PLIERS'] }),
    // WHISKEY
    p('Need a burn to dull the shaking.', 'fear', { actor: 'player', items: ['WHISKEY'] }),
    p('A swallow of courage. Bad courage.', 'bravado', { actor: 'player', items: ['WHISKEY'] }),
    p('Medicine. Bottled and cheap.', 'neutral', { actor: 'player', items: ['WHISKEY'] }),
    d("Top-shelf rotgut. Cheers to your funeral.", 'mocking', { actor: 'dealer', items: ['WHISKEY'] }),
    d('To your health. Oh, wait. Not yours.', 'mocking', { actor: 'dealer', items: ['WHISKEY'] }),
    d('A drink. You should try one. Last one is free.', 'cold', { actor: 'dealer', items: ['WHISKEY'] }),
    // TOURNIQUET
    p("Cinched tight. Won't bleed out on this chair.", 'neutral', { actor: 'player', items: ['TOURNIQUET'] }),
    p('Pull it tight. Next hit does half. That is the plan.', 'neutral', { actor: 'player', items: ['TOURNIQUET'] }),
    p('Strap on. Bite down.', 'bravado', { actor: 'player', items: ['TOURNIQUET'] }),
    d('Strapping down so I can keep beating you into the floor.', 'cold', { actor: 'dealer', items: ['TOURNIQUET'] }),
    d('Brace for impact. Mine, mostly.', 'cold', { actor: 'dealer', items: ['TOURNIQUET'] }),
    d('Cautious of me, is it not? No. Practical.', 'cold', { actor: 'dealer', items: ['TOURNIQUET'] }),
    // PENTAGRAM
    p("If I bleed, we trade what's left.", 'bravado', { actor: 'player', items: ['PENTAGRAM'] }),
    p('Swap. Whatever he has, I will take.', 'bravado', { actor: 'player', items: ['PENTAGRAM'] }),
    p('Dark bargain. Time to see who is cursed.', 'fear', { actor: 'player', items: ['PENTAGRAM'] }),
    d("Let's trade pulses, moron. Watch your gauge drop.", 'mocking', { actor: 'dealer', items: ['PENTAGRAM'] }),
    d('Blood for blood. I always win those.', 'cold', { actor: 'dealer', items: ['PENTAGRAM'] }),
    d('Hand me your pulse. I will give you mine. You will not like it.', 'cold', { actor: 'dealer', items: ['PENTAGRAM'] }),
    // CIGARETTE
    p('Give me a drag. Keep my wrist steady.', 'neutral', { actor: 'player', items: ['CIGARETTE'] }),
    p('Smoke. Slow breath. Slow hands.', 'relief', { actor: 'player', items: ['CIGARETTE'] }),
    p('One cigarette. Twenty seconds of invincible.', 'bravado', { actor: 'player', items: ['CIGARETTE'] }),
    d('Nicotine keeps me sharp while you fall apart.', 'cold', { actor: 'dealer', items: ['CIGARETTE'] }),
    d('Light it for me, will you. No. Never mind.', 'mocking', { actor: 'dealer', items: ['CIGARETTE'] }),
    d('A smoke. The only vice I can afford.', 'cold', { actor: 'dealer', items: ['CIGARETTE'] }),
    // SCALPEL
    p('Shortening the barrel. No missing at this range.', 'bravado', { actor: 'player', items: ['SCALPEL'] }),
    p('Take the front end off. Make it count.', 'bravado', { actor: 'player', items: ['SCALPEL'] }),
    p('Surgical. Do not think about it.', 'fear', { actor: 'player', items: ['SCALPEL'] }),
    d('Taking off the front end. Twice the hole in your chest.', 'cold', { actor: 'dealer', items: ['SCALPEL'] }),
    d('A little surgery. Do hold still.', 'mocking', { actor: 'dealer', items: ['SCALPEL'] }),
    d('Short barrel. Short future.', 'cold', { actor: 'dealer', items: ['SCALPEL'] }),
    // DEFIBRILLATOR
    p('Jolt the heart back into rhythm.', 'neutral', { actor: 'player', items: ['DEFIBRILLATOR'] }),
    p('Clear. Please do not kill me.', 'fear', { actor: 'player', items: ['DEFIBRILLATOR'] }),
    p('Electric. Bad idea. Best idea.', 'bravado', { actor: 'player', items: ['DEFIBRILLATOR'] }),
    d("A little copper juice. You didn't think I'd drop that easy, did you?", 'mocking', { actor: 'dealer', items: ['DEFIBRILLATOR'] }),
    d('Hold your breath. This one is loud.', 'cold', { actor: 'dealer', items: ['DEFIBRILLATOR'] }),
    d('Charged. Do not touch the table.', 'cold', { actor: 'dealer', items: ['DEFIBRILLATOR'] }),
    // MEDKIT
    p("Patching this up. I'm walking out of here.", 'bravado', { actor: 'player', items: ['MEDKIT'] }),
    p('Clean, wrap, move on. Do it quick.', 'neutral', { actor: 'player', items: ['MEDKIT'] }),
    p('Gauze and prayer.', 'neutral', { actor: 'player', items: ['MEDKIT'] }),
    d('Good as new. Now look at how bloody your side of the table is.', 'mocking', { actor: 'dealer', items: ['MEDKIT'] }),
    d('Wait here. I will be right as rain.', 'cold', { actor: 'dealer', items: ['MEDKIT'] }),
    d('You did not think I would be out of supplies, did you?', 'mocking', { actor: 'dealer', items: ['MEDKIT'] }),
    // SYRINGE
    p('Adrenaline straight into the chest.', 'bravado', { actor: 'player', items: ['SYRINGE'] }),
    p('Jab. Count to three. Do not look at the needle.', 'fear', { actor: 'player', items: ['SYRINGE'] }),
    p('Come on, heart. Come on.', 'fear', { actor: 'player', items: ['SYRINGE'] }),
    d('Quick hit in the ribs—stay tuned, dead man.', 'mocking', { actor: 'dealer', items: ['SYRINGE'] }),
    d('A little chemistry. You should have taken the class.', 'cold', { actor: 'dealer', items: ['SYRINGE'] }),
    d('Adrenaline. There is nothing quite like it.', 'cold', { actor: 'dealer', items: ['SYRINGE'] }),
    // RAZORBLADE
    p("Steel and blood. Let's turn the odds hot.", 'bravado', { actor: 'player', items: ['RAZORBLADE'] }),
    p('Cut deep. Feed the iron.', 'fear', { actor: 'player', items: ['RAZORBLADE'] }),
    p('This is going to hurt. Do it anyway.', 'fear', { actor: 'player', items: ['RAZORBLADE'] }),
    d('A little crimson tax to spice up your next chamber.', 'cold', { actor: 'dealer', items: ['RAZORBLADE'] }),
    d('Blood on brass. You know how it goes.', 'cold', { actor: 'dealer', items: ['RAZORBLADE'] }),
    d('Watch this. Do not look away.', 'mocking', { actor: 'dealer', items: ['RAZORBLADE'] }),
  ],

  ITEM_RESULT: [
    // MIRROR results (player): informational, always forced by the caller
    p('Crimson primer staring back. Next round is live.', 'fear', { actor: 'player', items: ['MIRROR'], variant: ['live'] }),
    p('Live. The next one is live. Do not point it at me.', 'fear', { actor: 'player', items: ['MIRROR'], variant: ['live'] }),
    p('There it is. Brass and powder. Live round.', 'neutral', { actor: 'player', items: ['MIRROR'], variant: ['live'] }),
    p('Hot chamber. I am glad I looked.', 'relief', { actor: 'player', items: ['MIRROR'], variant: ['live'] }),
    p("Empty air under the pin. This one's a blank.", 'relief', { actor: 'player', items: ['MIRROR'], variant: ['blank'] }),
    p('Blank. Clean as a whistle. I can use that.', 'relief', { actor: 'player', items: ['MIRROR'], variant: ['blank'] }),
    p('Nothing in there. Safe. For now.', 'relief', { actor: 'player', items: ['MIRROR'], variant: ['blank'] }),
    p('Dead primer. Not even a spark. I have a free one.', 'bravado', { actor: 'player', items: ['MIRROR'], variant: ['blank'] }),
    p('Live round under the hammer... glass just turned another chamber hot.', 'fear', { actor: 'player', items: ['MIRROR'], variant: ['flipOtherLive'] }),
    p('The hammer sits on a live one, and the glass cooked another further down. Wonderful.', 'fear', { actor: 'player', items: ['MIRROR'], variant: ['flipOtherLive'] }),
    p("Current chamber's blank, and the glass turned an upcoming one live.", 'fear', { actor: 'player', items: ['MIRROR'], variant: ['flipOtherBlank'] }),
    p('Blank under the hammer, but the glass warped a later one hot. Remember that.', 'neutral', { actor: 'player', items: ['MIRROR'], variant: ['flipOtherBlank'] }),
    p('Damn glass warped the last blank into a live round.', 'fear', { actor: 'player', items: ['MIRROR'], variant: ['flipCurrent'] }),
    p('The blank under the hammer went hot. Wonderful.', 'fear', { actor: 'player', items: ['MIRROR'], variant: ['flipCurrent'] }),
    p('Every round left in this cylinder is already live.', 'fear', { actor: 'player', items: ['MIRROR'], variant: ['allLive'] }),
    p('All brass left. Not a single empty. Great.', 'fear', { actor: 'player', items: ['MIRROR'], variant: ['allLive'] }),
    // MIRROR (dealer): deliberately vague, never reveals the shell
    d('Interesting... now I know exactly what is waiting.', 'cold', { actor: 'dealer', items: ['MIRROR'] }),
    d('Mm. Do not try to read my face.', 'cold', { actor: 'dealer', items: ['MIRROR'] }),
    d('There. Now I know. You will not.', 'mocking', { actor: 'dealer', items: ['MIRROR'] }),
    d('You wish you could see what I just saw.', 'mocking', { actor: 'dealer', items: ['MIRROR'] }),
    // PLIERS (both): the ejected shell is on the table for everyone
    p('Live copper hit the wood. That could have ended it.', 'fear', { actor: 'player', items: ['PLIERS'], variant: ['live'] }),
    p('Live round. Out of the cylinder, off my back.', 'relief', { actor: 'player', items: ['PLIERS'], variant: ['live'] }),
    p('Just a dead blank ejected.', 'neutral', { actor: 'player', items: ['PLIERS'], variant: ['blank'] }),
    p('A blank. Wasted my pliers on air.', 'neutral', { actor: 'player', items: ['PLIERS'], variant: ['blank'] }),
    d('Live shell out on the table. Saves a mess.', 'cold', { actor: 'dealer', items: ['PLIERS'], variant: ['live'] }),
    d('A live one. I would have hated to waste you on it.', 'cold', { actor: 'dealer', items: ['PLIERS'], variant: ['live'] }),
    d('Wasted brass. Empty blank.', 'cold', { actor: 'dealer', items: ['PLIERS'], variant: ['blank'] }),
    d('A blank. A fine use of pliers, is it not?', 'mocking', { actor: 'dealer', items: ['PLIERS'], variant: ['blank'] }),
    // WHISKEY
    p('Burns going down, steadies the ribs.', 'relief', { actor: 'player', items: ['WHISKEY'] }),
    p('Warm. A little better. Not much.', 'relief', { actor: 'player', items: ['WHISKEY'] }),
    d('Takes the sting right out.', 'cold', { actor: 'dealer', items: ['WHISKEY'] }),
    d('Smooth. You can have a sip. Of the bottle, in the morgue.', 'mocking', { actor: 'dealer', items: ['WHISKEY'] }),
    // TOURNIQUET
    p('Locked tight. Ready for the kick.', 'neutral', { actor: 'player', items: ['TOURNIQUET'] }),
    p('Strap is on. One hit, half price.', 'bravado', { actor: 'player', items: ['TOURNIQUET'] }),
    d('Strapped and braced.', 'cold', { actor: 'dealer', items: ['TOURNIQUET'] }),
    d('There. A little bit safer than you.', 'mocking', { actor: 'dealer', items: ['TOURNIQUET'] }),
    // PENTAGRAM
    p('What is yours is mine now. Check the gauge.', 'bravado', { actor: 'player', items: ['PENTAGRAM'] }),
    p('Our blood just changed hands.', 'neutral', { actor: 'player', items: ['PENTAGRAM'] }),
    d('Our blood just changed hands.', 'cold', { actor: 'dealer', items: ['PENTAGRAM'] }),
    d('Look at the gauge. Take your time.', 'mocking', { actor: 'dealer', items: ['PENTAGRAM'] }),
    // CIGARETTE
    p("Smoke hits deep. Nerves aren't shaking anymore.", 'relief', { actor: 'player', items: ['CIGARETTE'] }),
    p('Twenty seconds of calm. Spend them well.', 'bravado', { actor: 'player', items: ['CIGARETTE'] }),
    d("Breathe it in. Won't flinch on the next shot.", 'cold', { actor: 'dealer', items: ['CIGARETTE'] }),
    d('Smoke. The best medicine for a thin patience.', 'cold', { actor: 'dealer', items: ['CIGARETTE'] }),
    // SCALPEL
    p('Sawn flush. Next live round tears double.', 'bravado', { actor: 'player', items: ['SCALPEL'] }),
    p('Barrel is short. The next one will hurt.', 'bravado', { actor: 'player', items: ['SCALPEL'] }),
    d('Shorter barrel. Nowhere for you to duck.', 'cold', { actor: 'dealer', items: ['SCALPEL'] }),
    d('Done. Next one is double. Count your blessings.', 'cold', { actor: 'dealer', items: ['SCALPEL'] }),
    // DEFIBRILLATOR
    p("Chest feels scorched, but I'm still awake.", 'relief', { actor: 'player', items: ['DEFIBRILLATOR'] }),
    p('Hearts are not supposed to do that. It works though.', 'relief', { actor: 'player', items: ['DEFIBRILLATOR'] }),
    d('Burns like wire, keeps the pulse running.', 'cold', { actor: 'dealer', items: ['DEFIBRILLATOR'] }),
    d('There. A little less of me. Still more than you.', 'mocking', { actor: 'dealer', items: ['DEFIBRILLATOR'] }),
    // MEDKIT
    p('Wounds sealed. Back on even footing.', 'relief', { actor: 'player', items: ['MEDKIT'] }),
    p('Patched, stitched. That is the best I get.', 'relief', { actor: 'player', items: ['MEDKIT'] }),
    d('Cleaned up. Ready to finish this.', 'cold', { actor: 'dealer', items: ['MEDKIT'] }),
    d('Back to full. You can imagine my mood.', 'mocking', { actor: 'dealer', items: ['MEDKIT'] }),
    // SYRINGE
    p('Pulse hammering hard. Back in it.', 'bravado', { actor: 'player', items: ['SYRINGE'] }),
    p('Heart is racing. Alive. Very alive.', 'relief', { actor: 'player', items: ['SYRINGE'] }),
    d('That woke the blood right back up.', 'cold', { actor: 'dealer', items: ['SYRINGE'] }),
    d('Better. Much better. Maybe you should try one.', 'mocking', { actor: 'dealer', items: ['SYRINGE'] }),
    // RAZORBLADE
    p("Stings like hell... drip it straight onto the brass.", 'fear', { actor: 'player', items: ['RAZORBLADE'], variant: ['cut'] }),
    p('Steel bites. Warm blood. Do not drop the blade.', 'fear', { actor: 'player', items: ['RAZORBLADE'], variant: ['cut'] }),
    p("Already live—now it'll blow twice as hard.", 'bravado', { actor: 'player', items: ['RAZORBLADE'], variant: ['live'] }),
    p("Blood sealed the primer. That blank's live now.", 'fear', { actor: 'player', items: ['RAZORBLADE'], variant: ['blank'] }),
    d("Let's feed the iron a little red.", 'cold', { actor: 'dealer', items: ['RAZORBLADE'], variant: ['cut'] }),
    d('Not a flinch. Practice.', 'cold', { actor: 'dealer', items: ['RAZORBLADE'], variant: ['cut'] }),
    d('Already live. Double damage on this pull.', 'cold', { actor: 'dealer', items: ['RAZORBLADE'], variant: ['live'] }),
    d('That blank just turned live.', 'cold', { actor: 'dealer', items: ['RAZORBLADE'], variant: ['blank'] }),
  ],

  ITEM_FINISH: [
    d('Finished stalling? Put your finger back on the trigger.', 'mocking', PLAYER_SIDE),
    d("Won't save you. Your move.", 'cold', PLAYER_SIDE),
    d('Enjoy the crutch while it lasts.', 'mocking', PLAYER_SIDE),
    d('Done? Good. The clock is still ticking.', 'cold', PLAYER_SIDE),
    d('Cute. Back to the iron.', 'cold', PLAYER_SIDE),
    d('Buying time does not make the drum any lighter.', 'mocking', { actor: 'player', moods: ['confident', 'cruel', 'cold'] }),
    d('Fine. You have got your trinket. Now pull.', 'rattled', { actor: 'player', moods: ['rattled'] }),
    d('There. Neat and tidy. Now where were we.', 'cold', DEALER_SIDE),
    d('Do not mind that. Business as usual.', 'cold', DEALER_SIDE),
    d('Hands off. I am not finished.', 'cold', DEALER_SIDE),
    p('That is done. Back to the gun.', 'neutral', PLAYER_SIDE),
    p('Okay. Whatever happens, happens.', 'fear', { actor: 'player', pHp: [0, 0.5] }),
    p('Good. One edge, anyway.', 'bravado', PLAYER_SIDE),
  ],

  CONTINUE_TURN: [
    d('Dry click does not pay your debt. Keep pulling.', 'cold', { actor: 'player' }),
    d('Blank. Go again, if you have the stomach.', 'mocking', { actor: 'player' }),
    d('Another turn on the house. Do not expect a third.', 'mocking', { actor: 'player', blankStreak: [1, 9] }),
    d('Pull again. The drum is hungry.', 'cold', { actor: 'player' }),
    d('You are thrilled. I can see it. Go on.', 'mocking', { actor: 'player', pHp: [0.6, 1] }),
    d('Hm. You are still here. Keep going.', 'impressed', { actor: 'player', blankStreak: [2, 9] }),
    d('Still breathing. Looks like your luck just ran out—I go again.', 'mocking', { actor: 'dealer' }),
    d('Empty air. Now it gets ugly for you.', 'cold', { actor: 'dealer' }),
    d('Blank. Again. I would apologize if I meant it.', 'mocking', { actor: 'dealer' }),
    d('I keep the iron. You keep praying.', 'cold', { actor: 'dealer', moods: ['confident', 'cruel'] }),
    d('One more. Please. One more.', 'desperate', { actor: 'dealer', moods: ['rattled'] }),
    p('Again. Okay. Again.', 'neutral', { actor: 'player' }),
    p('The gun is still mine. Keep going.', 'bravado', { actor: 'player' }),
    p('He is keeping it. Of course he is.', 'fear', { actor: 'dealer' }),
    p('Another turn for him. Wonderful.', 'fear', { actor: 'dealer' }),
  ],

  IDLE: [
    d('Any day now. The street does not wait around for cold feet.', 'mocking'),
    d("You've been staring at that drum for ten seconds. Pull it or sit there all night.", 'mocking'),
    d('Quit sweating over the felt. Either you have nerve or you do not.', 'cold'),
    d('My boys upstairs are getting bored. Pick up the iron.', 'cold'),
    d('{secs} seconds. I could have emptied two drums by now.', 'mocking', { hesitation: [5000, 99999] }),
    d('Take your time. The ledger is patient. I am not.', 'cold'),
    d('Pray if you must. Praying is quiet. Praying is slow.', 'cold'),
    d('Choosing is the hard part. That is why most do not.', 'mocking', { branch: 'REVAMPED' }),
    d('Still deciding? Even a coin would be quicker.', 'mocking', { branch: 'REVAMPED' }),
    d('You can stare at the cylinder all you want. It is not blinking first.', 'mocking'),
    d('Hurry up. I get paid per hour, not per mercy.', 'cold', { hesitation: [9000, 99999] }),
    d('Look at that. He is terrified. A small man in a big chair.', 'cold', { moods: ['cruel'], pHp: [0, 0.5] }),
    d('No? Hm. Maybe I would not be in a hurry either.', 'rattled', { moods: ['rattled'] }),
    d('You are not going to faint on my table, are you?', 'mocking', { pHp: [0, 0.4] }),
    d('That hand is shaking, runner. It is getting loud.', 'mocking', { pHp: [0, 0.5], hesitation: [7000, 99999] }),
    p('Move. Move. Why are you not moving?', 'fear'),
    p('Think. One shot. One decision.', 'neutral'),
    p('He is watching. Breathe. Pick it up.', 'fear'),
    p('{secs} seconds. That is a lifetime in here.', 'fear', { hesitation: [5000, 99999] }),
    p('No second chance if I get this wrong.', 'fear', { pHp: [0, 0.4] }),
    p('Just do it. The longer you stare, the worse it gets.', 'bravado'),
    pd('Give me a second.', 'bravado', ['You have used many. Use another.', 'cold']),
  ],

  CYLINDER_EMPTY: [
    d('Six chambers wasted and you are still cluttering up my chair. Reloading.', 'mocking'),
    d("Drum's spent. Don't celebrate—I've got plenty more brass in my pocket.", 'cold'),
    d('Empty. Hand me the box. We start again.', 'cold'),
    d('That is all of it. Do not look so relieved.', 'mocking'),
    d('Spent. New drum. New chances. New ways to lose.', 'mocking'),
    d('You survived a drum. Congratulations, now do it again.', 'impressed', { moods: ['rattled', 'cold'] }),
    d('Done. That cylinder owes you nothing. The next one might.', 'cold', { moods: ['cruel', 'confident'] }),
    d('Spent... and I am still here. Let me reload and think.', 'rattled', { moods: ['rattled'] }),
    p('Spent. Take a breath while he loads.', 'relief'),
    p('The drum is dry. I am alive. Nothing else matters yet.', 'relief', { pHp: [0, 0.5] }),
    p('Another round is coming. Count them this time.', 'neutral'),
  ],

  DYING: [
    d('...You miserable bastard... take the case... my boys hear this door open, you are dead...', 'desperate', { actor: 'dealer' }),
    d('...Alright... you earned the blood... grab the cash and run...', 'impressed', { actor: 'dealer' }),
    d('...Do not look so proud... somebody always collects... hnh...', 'desperate', { actor: 'dealer' }),
    d('...Take it. Take it all. It will not buy you the street...', 'desperate', { actor: 'dealer', moods: ['rattled'] }),
    d('...I should have shot you at the door...', 'desperate', { actor: 'dealer', moods: ['confident', 'cruel', 'cold'] }),
    d('...Funny. I thought... I would be the one... telling the story...', 'impressed', { actor: 'dealer', moods: ['rattled', 'cold'] }),
    d("Clean up this idiot's mess and dump him by the docks.", 'cold', { actor: 'player' }),
    d("All that swagger for nothing. Ledger's closed.", 'mocking', { actor: 'player' }),
    d('Sixty grand did not buy you a miracle. Pity.', 'cold', { actor: 'player', moods: ['cruel', 'confident'] }),
    d('Three bricks short. Now a runner short.', 'cold', { actor: 'player' }),
    d('Almost, runner. Almost is not a currency.', 'impressed', { actor: 'player', moods: ['rattled', 'cold'] }),
    d('Somebody mop that up before the sun comes up.', 'cold', { actor: 'player' }),
    p('...No... not like this... not for three bricks...', 'fear', { actor: 'player' }),
    p('...Cold. It is so cold...', 'fear', { actor: 'player' }),
    p('...Should have run... should have run...', 'fear', { actor: 'player', pHp: [0, 0.4] }),
  ],

  VICTORY: [
    p('He is down. The case. Grab the case.', 'relief'),
    p('Sixty grand. Three bricks paid. Walk, do not run.', 'relief'),
    p('Alive. I am alive. Do not look back.', 'relief'),
    p('Get the case. Get out. Think later.', 'bravado'),
    p('His boys will be here soon. Move.', 'fear'),
    p('Hands are still shaking. They can shake in the car.', 'relief'),
    p('Never again. Never again. Never again.', 'fear', { pHp: [0, 0.4] }),
    p('One for the ledger. Not mine.', 'bravado', { pHp: [0.5, 1] }),
    p('Easy money. Easy, my ass.', 'bravado', { difficulty: ['NORMAL'] }),
    p('Nightmare table, and I am the one standing. Nobody will believe it.', 'bravado', { difficulty: ['NIGHTMARE'] }),
  ],

  SHOP: [
    d('Spending blood already? Smart. It does not keep.', 'mocking', { actor: 'player' }),
    d('A {item} for {cost}. You are paying for hope, runner.', 'mocking', { actor: 'player' }),
    d('Buy what you like. The dead cannot carry it.', 'cold', { actor: 'player' }),
    d('Oh, a {item}. Mind it, it bites.', 'cold', { actor: 'player' }),
    d('Pay up, runner. Nothing is free in here, not even fear.', 'cold', { actor: 'player' }),
    d('You have good taste in tools. Poor taste in tables.', 'mocking', { actor: 'player' }),
    d('Another {item}. Fine. I will see it coming.', 'rattled', { actor: 'player', moods: ['rattled'] }),
    p('{item}. {cost} of blood well spent. Maybe.', 'neutral', { actor: 'player' }),
    p('Spend it now. Dead men have no use for blood.', 'bravado', { actor: 'player' }),
    p('That is the {item}. Let us hope it is enough.', 'fear', { actor: 'player' }),
    p('Every item is a bet. This one, I like.', 'bravado', { actor: 'player' }),
  ],

  // ------------------------------------------------------------------ exploration
  EXPLORE_SPAWN: [
    q('YOU', "Dock shipment came up three bricks short. His runners vanished, and now my name's on the ledger.", undefined,
      ['YOU', "He's holed up behind the steel door in the back. Survive his table, take the cash, and get out before the heat closes in."]),
    q('YOU', 'Three bricks short and a name on the ledger. Funny how fast a runner\'s luck turns.', undefined,
      ['YOU', 'The Dealer sits behind the steel door at the back of the club. Beat his game, take the case, walk out. That is the plan.']),
    q('YOU', 'The bass is loud enough to bury a gunshot. Good. Bad. Both.', undefined,
      ['YOU', 'Three bricks went missing off the dock run. Somebody pays tonight. It might as well be him.']),
    q('YOU', 'Neon, sweat, sub-bass. Somewhere behind all of it, a man who wants his money.', undefined,
      ['YOU', 'Three bricks short. Sixty grand in a black case. One steel door at the end of the hall.']),
    q('YOU', 'Nightmare table, they say. Tonight I find out if that is a rumor.', { difficulty: ['NIGHTMARE', 'VERY_HARD'] },
      ['YOU', 'Three bricks short. Steel door at the back. One way in, one way out.']),
  ],

  EXPLORE_CORRIDOR: [
    q('ENFORCER', "End of the hall. Heavy steel door. Don't keep him waiting—he's already in a foul mood."),
    q('ENFORCER', 'Straight on. Steel door. Knock if you like. He will not answer.'),
    q('ENFORCER', 'Keep your hands out of your pockets. He likes his runners nervous and unarmed.'),
    q('YOU', 'Colder back here. The music thins out. Door at the end.'),
    q('ENFORCER', 'Last chance to turn around. No? Then walk.'),
  ],

  EXPLORE_DOOR: [
    q('THE DEALER', 'Shut that iron behind you. Sit down before your knees give out.'),
    q('THE DEALER', 'Close it. Whatever follows you in does not belong in my room.'),
    q('THE DEALER', "Don't stand there like a coat rack. Sit.", undefined, ['YOU', 'The door clanks shut behind me. No turning back now.']),
    q('THE DEALER', 'Bolt it. Good. Now it is just you, me, and the odds.'),
  ],

  EXPLORE_SEATED: [
    q('THE DEALER', 'Short three keys and you still had the nerve to walk in here. Sixty grand\'s sitting open in that case—earn your pulse or bleed on my floor.'),
    q('THE DEALER', 'Pull the chair in. Sixty grand, three bricks, six chambers. Everything adds up eventually.'),
    q('THE DEALER', 'You have heard the rules. I will not repeat them. Mistakes tonight are permanent.', undefined,
      ['YOU', 'Sixty grand in the case. A cold stare across the table. Start.']),
    q('THE DEALER', 'Sit. The case is yours if you outlast me. That is the only sentence worth knowing.'),
    q('THE DEALER', 'Look at you. Three bricks short and still sweating cleanly. Let us see how long that lasts.', { difficulty: ['NIGHTMARE', 'VERY_HARD'] }),
  ],

  NPC_CHATTER: [
    // LOOKOUT
    n('Keep your head down. Word is somebody skimmed half a brick off tonight\'s run.', 'neutral', { role: ['LOOKOUT'] }),
    n('Two streets over, unmarked cruisers already swept the alley. Settle up fast.', 'neutral', { role: ['LOOKOUT'] }),
    n('See the guy by the stairs? He keeps counting the exits. Do not be that guy.', 'neutral', { role: ['LOOKOUT'] }),
    n('Headlights have been circling the block for an hour. Could be nothing.', 'neutral', { role: ['LOOKOUT'], totalTalks: [2, 99] }),
    n('I watch the door. The door watches me. Nobody gets in without me knowing.', 'neutral', { role: ['LOOKOUT'] }),
    n('Whatever he asked of you, it is not a favor. Remember that.', 'neutral', { role: ['LOOKOUT'], difficulty: ['HARD', 'VERY_HARD', 'NIGHTMARE'] }),
    n('You again? Move along before I need to remember your face.', 'neutral', { role: ['LOOKOUT'], talks: [2, 99] }),
    n('Third time you have bothered me. Either buy something or beat it.', 'neutral', { role: ['LOOKOUT'], talks: [3, 99] }),
    n('Short three bricks, huh? Everybody on the street knows. Good luck.', 'neutral', { role: ['LOOKOUT'], totalTalks: [1, 99] }),
    // BARTENDER
    n('The last runner who tried talking his way out never made it past the VIP pillar.', 'neutral', { role: ['BARTENDER'] }),
    n('Keep walking past the dancefloor. Red light in the back corner.', 'neutral', { role: ['BARTENDER'] }),
    n('I pour. I do not listen. Pay for the first and forget the second.', 'neutral', { role: ['BARTENDER'] }),
    n('Whiskey is cheaper than a funeral. For now.', 'neutral', { role: ['BARTENDER'] }),
    n('You look like you could use a drink. You look like you could use more than a drink.', 'neutral', { role: ['BARTENDER'] }),
    n('Back room is quiet tonight. That is never good.', 'neutral', { role: ['BARTENDER'], totalTalks: [2, 99] }),
    n('Nothing for you on the house. I am not that kind of bar.', 'neutral', { role: ['BARTENDER'], talks: [2, 99] }),
    n('Still here? The table is waiting. The glasses are not.', 'neutral', { role: ['BARTENDER'], talks: [2, 99] }),
    n('They go in hard and come out quiet. Mostly they do not come out.', 'neutral', { role: ['BARTENDER'], difficulty: ['NIGHTMARE', 'VERY_HARD'] }),
    // HUSTLER
    n('Saw his crew pack sixty grand into a black case back there. Heavy stakes tonight.', 'neutral', { role: ['HUSTLER'] }),
    n('No one hears a .38 through twelve thousand watts of sub-bass.', 'neutral', { role: ['HUSTLER'] }),
    n('I could use a runner like you. Dumb, desperate, cheap.', 'neutral', { role: ['HUSTLER'] }),
    n('Bet the house on the Dealer. Everybody does. Nobody collects.', 'neutral', { role: ['HUSTLER'] }),
    n('Whisper is the case is rigged. I would not bet against a rigged case.', 'neutral', { role: ['HUSTLER'], totalTalks: [2, 99] }),
    n('Everybody has a price. Yours is three bricks, apparently.', 'neutral', { role: ['HUSTLER'], totalTalks: [1, 99] }),
    n('Back again? Buy a line or beat it.', 'neutral', { role: ['HUSTLER'], talks: [2, 99] }),
    n('I told you. Nobody leaves with the case. Odds are odds.', 'neutral', { role: ['HUSTLER'], talks: [2, 99] }),
    n('A bet on you? Fine. Two to one, and I take the one.', 'neutral', { role: ['HUSTLER'], difficulty: ['HARD', 'VERY_HARD', 'NIGHTMARE'] }),
    // ENFORCER
    n('Back hallway, heavy steel door. Hands where I can see them.', 'neutral', { role: ['ENFORCER'] }),
    n("You owe him product or blood. Either way, you're playing.", 'neutral', { role: ['ENFORCER'] }),
    n('Every runner walks in with a plan. Every runner walks out with a story. Or not.', 'neutral', { role: ['ENFORCER'] }),
    n('I am not here to hurt you. I am here so you do not leave early.', 'neutral', { role: ['ENFORCER'] }),
    n('Stand up straight. Nobody respects a slouch.', 'neutral', { role: ['ENFORCER'], totalTalks: [2, 99] }),
    n('Stop stalling. The door is that way, and so is your debt.', 'neutral', { role: ['ENFORCER'], talks: [2, 99] }),
    n('Third time. Is it courage or stupidity? Do not answer. Walk.', 'neutral', { role: ['ENFORCER'], talks: [3, 99] }),
    n('It is a long table. Few have the stomach for the whole of it.', 'neutral', { role: ['ENFORCER'], difficulty: ['NIGHTMARE', 'VERY_HARD'] }),
    // PATRON
    n("Don't stare at me, man. Keep moving.", 'neutral', { role: ['PATRON'] }),
    n("Lights are burning my eyes out. Get off the floor if you aren't buying.", 'neutral', { role: ['PATRON'] }),
    n('Heard shots from that back room last month. Management just turned the bass up.', 'neutral', { role: ['PATRON'] }),
    n('I did not see anything. I never see anything. That is how I stay a patron.', 'neutral', { role: ['PATRON'] }),
    n('Somebody paid for the whole floor tonight. Nobody is asking why.', 'neutral', { role: ['PATRON'] }),
    n('If you are going back there, tip the bartender first. Might help.', 'neutral', { role: ['PATRON'] }),
    n('Is it hot in here or is it just the sixty grand?', 'neutral', { role: ['PATRON'], totalTalks: [1, 99] }),
    n('Do not look at me. I am a ghost. Please be a ghost too.', 'neutral', { role: ['PATRON'], talks: [2, 99] }),
    n('I told you already. I know nothing. Nothing!', 'neutral', { role: ['PATRON'], talks: [2, 99] }),
    n('You keep talking to everyone. That is how they remember you.', 'neutral', { role: ['PATRON'], totalTalks: [4, 99] }),
    n('Three bricks? Hah. I once lost four and lived.', 'neutral', { role: ['PATRON'], totalTalks: [2, 99] }),
    n('Pretty sure he wants the case back more than the bricks.', 'neutral', { role: ['PATRON'], totalTalks: [3, 99] }),
    n('Wish I had your nerve. Or your death wish. Hard to tell.', 'neutral', { role: ['PATRON'], difficulty: ['NIGHTMARE', 'VERY_HARD'] }),
    n('Old school rules in there. One barrel, no choices.', 'neutral', { role: ['PATRON'], branch: 'CLASSIC' }),
  ],
};

// ---------------------------------------------------------------- finalize

const SLOT_RE = /\{(\w+)\}/g;
const slotsOf = (draft: Draft): string[] => {
  const found = new Set<string>();
  const scan = (text: string) => { for (const m of text.matchAll(SLOT_RE)) found.add(m[1]); };
  scan(draft.text);
  draft.then?.forEach(f => scan(f.text));
  return [...found];
};

export const LINES: LineTable = Object.fromEntries(
  (Object.entries(DEFS) as Array<[DialogueEventType, Draft[]]>).map(([type, drafts]) => [
    type,
    drafts.map((draft, i): LineDef => ({ ...draft, id: `${type}.${i}`, slots: slotsOf(draft) })),
  ]),
) as LineTable;

/** Total number of authored lines (follow-up replies are counted separately by countLines). */
export function countLines(table: LineTable = LINES): { total: number; replies: number; byEvent: Record<string, number>; bySpeaker: Record<string, number> } {
  let total = 0;
  let replies = 0;
  const byEvent: Record<string, number> = {};
  const bySpeaker: Record<string, number> = {};
  for (const [type, defs] of Object.entries(table) as Array<[string, LineDef[]]>) {
    byEvent[type] = defs.length;
    for (const l of defs) {
      total += 1;
      bySpeaker[l.speaker] = (bySpeaker[l.speaker] ?? 0) + 1;
      for (const f of l.then ?? []) {
        replies += 1;
        bySpeaker[f.speaker] = (bySpeaker[f.speaker] ?? 0) + 1;
      }
    }
  }
  return { total, replies, byEvent, bySpeaker };
}
