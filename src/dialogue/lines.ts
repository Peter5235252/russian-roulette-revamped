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
    d('Look close, genius. Real brass, real steel. No card tricks down here.', 'mocking'),
    d('Six holes. Keep count in that thick skull if you wanna drive home.', 'cold'),
    d("Hear 'em drop? Let's see you count past three with hands shaking like that.", 'mocking'),
    d("{liveRounds}, {blankRounds}. That's all the honesty you're getting tonight.", 'cold'),
    d("{liveRounds} in the drum. Count 'em again when you find the nerve.", 'cold'),
    d('Six chambers. Not one of them likes you.', 'mocking'),
    d("Hear that? That's {liveRounds} making up their minds.", 'cold'),
    d("Eyes on me while I load. You'll wanna remember this face.", 'cold'),
    d('Slow. Hear that? Every single one.', 'cold', { moods: ['cruel', 'confident'] }),
    d('The {round} drum already. Stubborn looks good on a headstone.', 'mocking', { round: [2, 99] }),
    d('Fresh drum, same old you.', 'mocking', { round: [2, 99] }),
    d('Still on your feet? Let me fix that.', 'mocking', { round: [2, 99], moods: ['cruel', 'confident'] }),
    d("Reloading. Don't read into my hands. They're fine. Fine.", 'rattled', { moods: ['rattled'] }),
    d("You made me bleed. Load it, spin it. We'll see who's laughing.", 'rattled', { moods: ['rattled'], round: [2, 99] }),
    d("Clean slate, bleeding man. Don't get comfortable.", 'cold', { pHp: [0, 0.5] }),
    d('Nightmare table, runner. Nobody made you pick this stool.', 'cold', { difficulty: ['NIGHTMARE'] }),
    d("Hard table. I only deal it to guys who think they're special.", 'mocking', { difficulty: ['HARD', 'VERY_HARD'] }),
    d('Classic rules. No choices, just a barrel and a pulse.', 'cold', { branch: 'CLASSIC' }),
    p("Six holes. Three bricks. Don't think about the math.", 'fear'),
    p("Eyes on the drum. Don't let him see you counting.", 'neutral'),
    p("Every click of that cylinder's somebody I owe.", 'fear'),
    p('Okay. New drum. New odds. Same bad idea.', 'bravado'),
    p("Count the brass. Don't count on luck.", 'neutral', { round: [2, 99] }),
    pd('Load it up.', 'bravado', ['Eager. They always are. Right up till the click.', 'mocking'], undefined, 0.5),
  ],

  PLAYER_TURN: [
    d("Iron to your jaw. Squeeze. Talk's cheap.", 'cold', { branch: 'CLASSIC' }),
    d("Pick it up, tough guy. Let's hear you talk with a barrel on your temple.", 'mocking', { branch: 'CLASSIC' }),
    d('Why the staring? Thumb the hammer back and pray.', 'mocking', { branch: 'CLASSIC' }),
    d('No picking targets in this house. Just you and the chamber.', 'cold', { branch: 'CLASSIC' }),
    d("{liveRounds} in {chambersLeft}. Pull it, or admit what you're.", 'mocking', { branch: 'CLASSIC' }),
    d('Muzzle to the temple, thumb on the hammer. You know the drill.', 'cold', { branch: 'CLASSIC' }),
    d('Your turn, hotshot. Pick it up. Show me something.', 'mocking', { branch: 'REVAMPED' }),
    d("Go on, point it at me, at you, whatever. You're sweating through your collar either way.", 'mocking', { branch: 'REVAMPED' }),
    d("It's sitting right in front of you. Stop stalling.", 'cold', { branch: 'REVAMPED' }),
    d("Me or you. Pick one. Live with it. Or don't.", 'cold', { branch: 'REVAMPED' }),
    d('Blank on your own head keeps the turn. Live one costs double. Tempting, huh?', 'cold', { branch: 'REVAMPED', shots: [0, 2] }),
    d('Aim where you figure it hurts most.', 'mocking', { branch: 'REVAMPED' }),
    d('{playerHp} HP left in you. Spend it smart.', 'cold', { pHp: [0, 0.6] }),
    d('Quiet enough in here to hear you swallow.', 'mocking'),
    d('Your turn. Try not to waste it.', 'cold'),
    d("Go on. ...Go on. I'm not scared of you.", 'rattled', { moods: ['rattled'] }),
    d("Pick it up. You've earned the right to be scared.", 'impressed', { moods: ['rattled', 'cold'], dHp: [0, 0.6] }),
    d('Pick it up. Hate to bury you unspent.', 'mocking', { moods: ['cruel'] }),
    d('Quiet table. Every blank so far was a favor. Nobody gets three.', 'cold', { blankStreak: [3, 9] }),
    d("C'mon. Take the gun. End it. My way or yours.", 'desperate', { moods: ['rattled'], dHp: [0, 0.3] }),
    p("Breathe. Hands steady. It's just a gun.", 'fear'),
    p("One chamber at a time. That's all it's.", 'neutral'),
    p("Don't look at him. Look at the drum.", 'fear'),
    p('Sixty grand. Sixty grand. Sixty grand.', 'bravado'),
    p("Been in worse rooms. ...No I haven't.", 'bravado'),
    p("{playerHp} left. One bad pull and I'm a closed ledger.", 'fear', { pHp: [0, 0.35] }),
    p('Still standing. Keep it that way.', 'relief', { blankStreak: [1, 9] }, 0.8),
    dp("Whenever you're ready.", 'cold', ['Was ready three bricks ago.', 'bravado']),
    pd('My go.', 'bravado', ['Then go.', 'cold']),
  ],

  DEALER_TURN: [
    d('Slide it over. Watch how a real player holds steel.', 'mocking'),
    d('My turn. Sit still and watch.', 'cold'),
    d("Hands off the table. Let's see what scraps you left me.", 'mocking'),
    d('Easy. I got it from here.', 'cold'),
    d("Don't blink. I hate repeating myself.", 'cold'),
    d("Pass it back, runner. You're just warming it up for me.", 'mocking'),
    d("My go. Say don't look? Nah. You'll anyway.", 'mocking', { moods: ['confident', 'cruel'] }),
    d("Let's see if you left me anything worth the trouble.", 'cold', { moods: ['cold', 'confident'] }),
    d("You hit me. I noticed. I'll remember that.", 'rattled', { moods: ['rattled'], dHp: [0, 0.7] }),
    d("Steady. Steady. It's a game. Just a game.", 'rattled', { moods: ['rattled'], dHp: [0, 0.4] }),
    d('{dealerHp} left in me and the drum still likes you. Enjoy it.', 'rattled', { moods: ['rattled'] }),
    d('Look at you, bleeding for me. My turn to collect.', 'mocking', { moods: ['cruel'], pHp: [0, 0.5] }),
    d('One more. Maybe two. Then we both go home. Well. One of us.', 'cold', { moods: ['cruel'], pHp: [0, 0.4] }),
    d("Nobody's lasted this long at this table in a while.", 'impressed', { shots: [4, 99], moods: ['cold', 'rattled'] }),
    p('Watch his hands. Watch his hands.', 'fear'),
    p('Breathe out. Let him have his turn.', 'neutral'),
    p("He's enjoying this. That's the worst part.", 'fear', { pHp: [0, 0.6] }),
    p('Come on. Miss me. Just miss.', 'fear', { odds: [0.35, 1] }),
    p("Every turn he takes, I don't. Great.", 'neutral'),
  ],

  DEALER_THINKING: [
    d('Quit breathing so loud. Doing the math here.', 'cold'),
    d('Got that desperate look already, huh. Gimme two seconds.', 'mocking'),
    d("Look at you twitching... let's see what's left in the drum.", 'mocking'),
    d("Shh. This part you won't enjoy.", 'cold'),
    d("{liveRounds} against {blankRounds}. I like those numbers. You won't.", 'cold', { moods: ['confident', 'cruel', 'cold'] }),
    d("Hmm. Let's see how scared you really are.", 'mocking'),
    d('Gimme a second. I want you sweating for it.', 'cold'),
    d("Thinking. Should've tried it earlier. Habit's good for you.", 'mocking'),
    d("Don't look at me. Look at the iron.", 'cold'),
    d('Hold on. Gimme a sec. Just a sec.', 'rattled', { moods: ['rattled'] }),
    d("Dice've been rude to me lately.", 'rattled', { moods: ['rattled'] }),
    d('One sec, runner. Not in a hurry to be wrong.', 'cold', { odds: [0.4, 1] }),
    d('You stopped bleeding for a second. Huh. Nice.', 'impressed', { blankStreak: [2, 9] }),
    d("Nothing left in here but my patience. And that's thin.", 'cold', { odds: [0, 0.2] }),
    p("Don't look away. If he blinks, you catch it.", 'neutral'),
    p("Whatever he's calculating, it isn't for me.", 'fear', { pHp: [0, 0.6] }),
    p('Count with him. Beat him to it.', 'bravado'),
  ],

  AIM: [
    d("This one's for you.", 'cold', { actor: 'dealer', target: 'player' }),
    d('Say hello to the barrel.', 'mocking', { actor: 'dealer', target: 'player' }),
    d('Hold still. Makes it easier.', 'cold', { actor: 'dealer', target: 'player' }),
    d("Right between the eyes. Don't take it personally.", 'cold', { actor: 'dealer', target: 'player', moods: ['cruel', 'confident'] }),
    d('I know this one. Smile.', 'cold', { actor: 'dealer', target: 'player', knew: 'live' }),
    d("You took plenty from me. Here's your receipt.", 'rattled', { actor: 'dealer', target: 'player', moods: ['rattled'] }),
    d('Last words? Nah? Good.', 'cold', { actor: 'dealer', target: 'player', pHp: [0, 0.35] }),
    d("Mine, then. Watch how it's done.", 'cold', { actor: 'dealer', target: 'dealer' }),
    d('To my health.', 'mocking', { actor: 'dealer', target: 'dealer' }),
    d("Don't bother praying for me.", 'mocking', { actor: 'dealer', target: 'dealer' }),
    d("Oh, this one's safe. Watch.", 'cold', { actor: 'dealer', target: 'dealer', knew: 'blank' }),
    d('Bold, I know.', 'cold', { actor: 'dealer', target: 'dealer', moods: ['confident', 'cruel'] }),
    d('Steady. Steady... here goes.', 'desperate', { actor: 'dealer', target: 'dealer', moods: ['rattled'] }),
    p("At him. Don't flinch.", 'bravado', { actor: 'player', target: 'dealer' }, 0.7),
    p('Right at that smug face.', 'bravado', { actor: 'player', target: 'dealer' }, 0.7),
    p('Look him in the eye and pull.', 'bravado', { actor: 'player', target: 'dealer' }, 0.7),
    p('Odds are good? Point it at him.', 'neutral', { actor: 'player', target: 'dealer', odds: [0.5, 1] }, 0.7),
    p('My own head. Real clever.', 'fear', { actor: 'player', target: 'player' }, 0.7),
    p('Please be a blank. Please be a blank.', 'fear', { actor: 'player', target: 'player' }, 0.8),
    p('Cold iron on my temple. Hold it together.', 'fear', { actor: 'player', target: 'player' }, 0.7),
    p('Bet on myself. Done worse.', 'bravado', { actor: 'player', target: 'player', blankStreak: [1, 9] }, 0.7),
    p("Coin flip. It's just a coin flip.", 'fear', { actor: 'player', odds: [0.3, 0.6] }, 0.6),
  ],

  // ------------------------------------------------------------------ match: shots
  BLANK_ON_OTHER: [
    d('*Click.* Hah! Empty brass, idiot. Thought a dead pin was gonna drop me?', 'mocking', { actor: 'player' }),
    d('Aimed right at my face and pulled air. Ouch. Embarrassing.', 'mocking', { actor: 'player' }),
    d('Dry hammer. Hope you said your prayers before you walked in.', 'cold', { actor: 'player' }),
    d('Blank. Aw, you look so disappointed.', 'mocking', { actor: 'player' }),
    d('Dry. And now I get to shoot back.', 'cold', { actor: 'player' }),
    d('That one was supposed to save you.', 'cold', { actor: 'player', pHp: [0, 0.5] }),
    d('Click. {streak} blank in a row. House loves you.', 'mocking', { actor: 'player', blankStreak: [3, 9] }),
    d('Lucky. I was braced for the bang.', 'rattled', { actor: 'player', moods: ['rattled'] }),
    d("Felt that one. Don't do it again.", 'rattled', { actor: 'player', moods: ['rattled'], blankStreak: [1, 9] }),
    d("You're good at this. Almost impressed.", 'impressed', { actor: 'player', moods: ['rattled', 'cold'], dHp: [0, 0.5] }),
    d("Blank for me, bullet for you. That's how it works.", 'cold', { actor: 'dealer', target: 'player', moods: ['cruel'] }),
    d("Blank. Lucky you. Won't happen twice.", 'cold', { actor: 'dealer' }),
    d('Dry click. Stop praying. Well. Maybe not yet.', 'mocking', { actor: 'dealer' }),
    d('Nothing. Look at that face. Pure relief.', 'mocking', { actor: 'dealer' }),
    d("Blank. Happens. Won't matter.", 'cold', { actor: 'dealer', moods: ['rattled', 'cold'] }),
    p('Click. Course it was. Course it was a blank.', 'fear', { actor: 'player' }, 0.8),
    p('Dead pin. Next time I pick better.', 'neutral', { actor: 'player' }),
    p("He didn't even blink.", 'fear', { actor: 'player' }, 0.8),
    p('Damn. That was my shot.', 'fear', { actor: 'player', odds: [0.35, 1] }),
    p("Blank at him. Doesn't hurt him. Doesn't hurt me.", 'neutral', { actor: 'player' }, 0.8),
    p("He fired. I'm still here. Breathe.", 'relief', { actor: 'dealer' }),
    p('Blank. Keep breathing.', 'relief', { actor: 'dealer' }),
    p('Click. Thank God. Thank... something.', 'relief', { actor: 'dealer', pHp: [0, 0.5] }),
    p("Just air this time. Don't count on it twice.", 'neutral', { actor: 'dealer' }),
  ],

  BLANK_ON_SELF: [
    d("Hah! Told you it wasn't mine. Look at you go pale.", 'mocking', { actor: 'dealer' }),
    d('Dry click. You looked so hopeful there for a second.', 'mocking', { actor: 'dealer' }),
    d("Blank. As planned. Next one's yours.", 'cold', { actor: 'dealer' }),
    d('Nothing. Nerves of a statue, me.', 'cold', { actor: 'dealer', moods: ['confident', 'cruel'] }),
    d("{streak} blank in a row. Guess I'm just luckier than you.", 'mocking', { actor: 'dealer', blankStreak: [3, 9] }),
    d("Click. My heart skipped. Don't tell anyone.", 'rattled', { actor: 'dealer', moods: ['rattled'] }),
    d('Whew. Nothing. ...Nothing happened. Good.', 'desperate', { actor: 'dealer', moods: ['rattled'], dHp: [0, 0.4] }),
    d('Damn... dry primer. Not dead yet.', 'cold', { actor: 'dealer', dHp: [0, 0.5] }),
    d('Dry primer. Still in the chair.', 'cold', { actor: 'dealer' }),
    d('Still breathing. Sit tight.', 'cold', { actor: 'dealer' }),
    d('Empty. Saw your shoulders drop. Do it again.', 'mocking', { actor: 'dealer' }),
    d('Blank. Lucky bastard. Keep it on your head and go again.', 'mocking', { actor: 'player', branch: 'REVAMPED' }),
    d("Dry click doesn't pay your debt.", 'cold', { actor: 'player' }),
    d("You won't get that lucky forever.", 'cold', { actor: 'player' }),
    d('Blank on your own head. Show-off.', 'mocking', { actor: 'player', branch: 'REVAMPED' }),
    d("{streak} blank in a row. The cylinder's playing with you.", 'cold', { actor: 'player', blankStreak: [3, 9] }),
    d("Hm. You're really not scared. Huh.", 'impressed', { actor: 'player', moods: ['rattled', 'cold'] }),
    d("Nobody's done that three in a row in this room.", 'impressed', { actor: 'player', blankStreak: [3, 9] }),
    d("Well, well. Now I'm worried.", 'rattled', { actor: 'player', moods: ['rattled'], blankStreak: [2, 9] }),
    d('Click. So you get to bleed another turn.', 'cold', { actor: 'player', moods: ['cruel'] }),
    p('Damn... dry primer. Not dead yet.', 'relief', { actor: 'player' }),
    p('Empty chamber. Keep breathing.', 'relief', { actor: 'player' }),
    p('Just steel on pin. Still in this chair.', 'relief', { actor: 'player' }),
    p('Blank. Blank. Okay. Okay.', 'relief', { actor: 'player', pHp: [0, 0.5] }),
    p('Too close. {liveRounds} left to dodge.', 'fear', { actor: 'player', odds: [0.4, 1] }),
    p('{streak} blanks in a row. Stop now, or push?', 'bravado', { actor: 'player', blankStreak: [3, 9] }),
    p('Click. ...Did that just happen?', 'relief', { actor: 'player' }),
    p('Sweat in my eyes. Everywhere. Still here.', 'relief', { actor: 'player', pHp: [0, 0.4] }),
    p('Easy. Nothing to it.', 'bravado', { actor: 'player', pHp: [0.7, 1] }),
    p('Like flipping a really sharp coin.', 'bravado', { actor: 'player', blankStreak: [2, 9] }),
    pd('Not today.', 'bravado', ["Don't get cocky. The drum's not done with you.", 'cold'], { actor: 'player' }),
    pd('That all you got?', 'bravado', ["Don't ask for more. I might oblige.", 'cold'], { actor: 'player', pHp: [0.5, 1] }),
    dp('Blank. You flinched.', 'mocking', ["Didn't.", 'bravado'], { actor: 'dealer' }),
  ],

  LIVE_HIT_OTHER: [
    d('Ugh! Cheap lead! That all you got?', 'rattled', { actor: 'player', moods: ['confident', 'cold', 'cruel'] }),
    d('Graze me all you want, idiot. Takes more than one slug.', 'mocking', { actor: 'player', moods: ['confident', 'cruel'] }),
    d("Keep grinning while you've got teeth. Next chamber won't miss.", 'cold', { actor: 'player' }),
    d('You hit me. Good for you. Savor it.', 'cold', { actor: 'player' }),
    d('{damage} off the top. Paid more than that for this suit.', 'mocking', { actor: 'player', moods: ['confident', 'cruel'] }),
    d("That's blood. My blood. You're gonna regret that.", 'rattled', { actor: 'player', moods: ['rattled'] }),
    d("Damn... damn. Fine. We're even. Not even close, but even.", 'rattled', { actor: 'player', moods: ['rattled'], dHp: [0, 0.6] }),
    d("Beginner's luck. It doesn't last.", 'cold', { actor: 'player', shots: [0, 3] }),
    d("{hits} hits in a row. Fine. Let's see a fourth.", 'impressed', { actor: 'player', hitStreak: [2, 9] }),
    d('Not bad. Not good either. Not dead.', 'cold', { actor: 'player', dHp: [0, 0.5] }),
    d('Hah! Look at that shirt, half red already. Still want the suitcase?', 'mocking', { actor: 'dealer', target: 'player' }),
    d('Eat that, hero. Nobody walks outta this basement clean.', 'cold', { actor: 'dealer', target: 'player', moods: ['cruel', 'confident'] }),
    d('Told ya! Look at you hunched over like a whipped dog.', 'mocking', { actor: 'dealer', target: 'player' }),
    d('{damage} gone. {playerHp} left. Do the math, runner.', 'cold', { actor: 'dealer', target: 'player' }),
    d("That's what three bricks short sounds like.", 'cold', { actor: 'dealer', target: 'player', moods: ['cruel', 'confident'] }),
    d("One hit down. Won't get bored.", 'cold', { actor: 'dealer', target: 'player', hitStreak: [1, 1] }),
    d("Again? You're terrible at dodging.", 'mocking', { actor: 'dealer', target: 'player', hitStreak: [2, 9] }),
    d("Sorry about that. Nah, I'm not.", 'mocking', { actor: 'dealer', target: 'player' }),
    d("A hit. Feels good, doesn't it? ...Doesn't it?", 'rattled', { actor: 'dealer', target: 'player', moods: ['rattled'] }),
    p('Hit! He bleeds like everybody else.', 'bravado', { actor: 'player', target: 'dealer' }),
    p('{damage} off him. Keep it coming.', 'bravado', { actor: 'player', target: 'dealer' }),
    p('That was real. That actually landed.', 'relief', { actor: 'player', target: 'dealer' }),
    p('Again. Can do it again.', 'bravado', { actor: 'player', target: 'dealer', hitStreak: [2, 9] }),
    p("He's not laughing now.", 'bravado', { actor: 'player', target: 'dealer', moods: ['rattled'] }),
    p('Ahh, god, that burns!', 'fear', { actor: 'dealer', target: 'player' }),
    p("Hit. I'm hit. Keep it together.", 'fear', { actor: 'dealer', target: 'player' }),
    p("Warm. Why's it warm? ...Oh.", 'fear', { actor: 'dealer', target: 'player', pHp: [0, 0.5] }),
    p('{playerHp} HP. Not done. Not done yet.', 'fear', { actor: 'dealer', target: 'player', pHp: [0, 0.6] }),
    pd('Is that all?', 'bravado', ["Oh, we're just getting started.", 'cold'], { actor: 'dealer', target: 'player', pHp: [0.5, 1] }),
    dp("You're bleeding on my floor.", 'mocking', ["Keep talking. I'm counting.", 'bravado'], { actor: 'player', target: 'dealer', dHp: [0, 0.8] }),
  ],

  LIVE_HIT_SELF: [
    d('Double the pain, runner. Greedy.', 'mocking', { actor: 'player', branch: 'REVAMPED' }),
    d("Shot yourself. Efficient. Couldn't have done it better.", 'mocking', { actor: 'player', branch: 'REVAMPED' }),
    d('Sting? Should. {damage} gone.', 'cold', { actor: 'player' }),
    d('Doing my job for me. Keep going.', 'cold', { actor: 'player', moods: ['cruel', 'confident'] }),
    d("Live one, your own head. Courage or bad math. Can't tell.", 'cold', { actor: 'player' }),
    d('Hm. Hurt to watch that one. Almost.', 'impressed', { actor: 'player', moods: ['rattled', 'cold'] }),
    d("Didn't even have to pull the trigger.", 'mocking', { actor: 'player', moods: ['confident', 'cruel'] }),
    d('Ha. Live round, my own chamber. Bad bet. Okay.', 'rattled', { actor: 'dealer', moods: ['rattled'] }),
    d('That one went right through me. Fine. Still here.', 'rattled', { actor: 'dealer' }),
    d('Not dead. Not even close. Sorry to disappoint.', 'cold', { actor: 'dealer' }),
    d('Burns. Good reminder why I do this.', 'cold', { actor: 'dealer', moods: ['cold', 'confident'] }),
    d('Think that was luck? Took it on purpose.', 'mocking', { actor: 'dealer', moods: ['confident', 'cruel'] }),
    p('Agh! My own... what was I thinking?', 'fear', { actor: 'player' }),
    p("{damage} off. Don't do that again.", 'fear', { actor: 'player' }),
    p("Pain. Good. Means I'm alive.", 'bravado', { actor: 'player' }),
    p('That was stupid. Stupid, stupid, stupid.', 'fear', { actor: 'player', pHp: [0, 0.5] }),
    p('He shot himself. Madman.', 'neutral', { actor: 'dealer' }),
    p('So he can bleed. Good.', 'bravado', { actor: 'dealer' }),
    p("Did he mean that? He didn't mean that. Did he?", 'neutral', { actor: 'dealer' }),
  ],

  TOURNIQUET_ABSORBED: [
    d('Tourniquet. Cute. Only halves the hole.', 'mocking', { actor: 'player' }),
    d('Half the damage. Half the fun.', 'mocking', { actor: 'player' }),
    d('You bought yourself a few more turns. Not many.', 'cold', { actor: 'player' }),
    d("Hm. Strap held. Don't get used to it.", 'cold', { actor: 'player' }),
    d("Strapped in and stubborn. That's the last one, right?", 'impressed', { actor: 'player', moods: ['rattled', 'cold'] }),
    d("Should've been a kill. Don't say thanks.", 'cold', { actor: 'player', pHp: [0, 0.4] }),
    d('Pah. Cheap trick worked. Once.', 'rattled', { actor: 'dealer', moods: ['rattled'] }),
    d("Half. Only half. I'll take it.", 'cold', { actor: 'dealer' }),
    d('My strap, my rules. Thanks a lot.', 'mocking', { actor: 'dealer', moods: ['confident', 'cruel'] }),
    d('You saw nothing. Flesh wound.', 'cold', { actor: 'dealer' }),
    p('Strap held! Half the damage, all the relief.', 'relief', { actor: 'player' }),
    p('Tourniquet bit down. Thank God for cheap gear.', 'relief', { actor: 'player' }),
    p("Should've been worse. Only {damage}.", 'relief', { actor: 'player' }),
    p("{playerHp} left and I'm still upright. Because of a strap.", 'relief', { actor: 'player', pHp: [0, 0.5] }),
    p('His strap held. Dammit. That was supposed to count.', 'neutral', { actor: 'dealer' }),
    p('Half. Great. So hit him again.', 'bravado', { actor: 'dealer' }),
  ],

  LOW_HP: [
    d("One more graze and you're painting my concrete. Should've stayed on the docks.", 'cold', { actor: 'player' }),
    d('Look at those hands shaking. Already half a corpse. Just pull the trigger.', 'mocking', { actor: 'player' }),
    d('{playerHp} HP. Decent pulse for a bad night.', 'cold', { actor: 'player' }),
    d('Running outta runner, huh.', 'mocking', { actor: 'player' }),
    d('One bullet. One. Can you feel it from there?', 'cold', { actor: 'player', moods: ['cruel', 'confident'] }),
    d('Stopped talking, huh? Good. Save your breath.', 'cold', { actor: 'player' }),
    d("Look at that. The brave one's going gray.", 'mocking', { actor: 'player', pHp: [0, 0.25] }),
    d('Still time to apologize. If you want.', 'mocking', { actor: 'player', pHp: [0, 0.25] }),
    d("That's not good. That's not good at all. Lemme think.", 'desperate', { actor: 'dealer', moods: ['rattled'] }),
    d("{dealerHp} left. Don't get excited, runner.", 'rattled', { actor: 'dealer', moods: ['rattled'] }),
    d("Think you've got me? You've got a wounded animal.", 'rattled', { actor: 'dealer' }),
    d("Hm. I'm hurt. Never should've let you sit.", 'rattled', { actor: 'dealer', moods: ['rattled', 'cold'] }),
    d('Taken worse. Dealt worse, too.', 'cold', { actor: 'dealer', moods: ['cold', 'confident', 'cruel'] }),
    d("Fine. Fine. You're better than I figured.", 'impressed', { actor: 'dealer', moods: ['rattled', 'cold'] }),
    p("{playerHp}. C'mon. Hang on.", 'fear', { actor: 'player' }),
    p("Vision's going gray. Stay up. Stay up.", 'fear', { actor: 'player', pHp: [0, 0.25] }),
    p("Can hear my own heartbeat. That's bad.", 'fear', { actor: 'player' }),
    p('Almost out. Almost. Find something. Anything.', 'fear', { actor: 'player' }),
    p("One more and I'm gone. So... no more.", 'bravado', { actor: 'player' }),
    p("He's bleeding too. Two corpses at a card table.", 'bravado', { actor: 'dealer' }),
    p('{dealerHp} left in him. Almost.', 'bravado', { actor: 'dealer' }),
    p("Look at him. He's scared. Finally.", 'bravado', { actor: 'dealer', moods: ['rattled'] }),
  ],

  // ------------------------------------------------------------------ match: items
  ITEM_USED: [
    // generic repeat remarks
    d("That's your {nth} {item}. Stocking up for a funeral?", 'mocking', { actor: 'player', nth: [2, 9] }),
    d("A {nth} {item}. Don't run out before you run out.", 'cold', { actor: 'player', nth: [2, 9] }),
    d('Another {item}. Making a habit of me, huh.', 'mocking', { actor: 'player', nth: [2, 9] }),
    d('My {nth} {item} tonight. Take notes.', 'cold', { actor: 'dealer', nth: [2, 9] }),
    d('Yep, another {item}. I can afford it.', 'mocking', { actor: 'dealer', nth: [2, 9], moods: ['confident', 'cruel'] }),
    p("{nth} {item}. Stock's getting thin.", 'neutral', { actor: 'player', nth: [2, 9] }),
    p("Another {item}. It's not about luck anymore.", 'fear', { actor: 'player', nth: [2, 9], pHp: [0, 0.5] }),
    p("He's using the {item} again. Count 'em.", 'neutral', { actor: 'dealer', nth: [2, 9] }),
    // MIRROR
    p("Let's see what's under the hammer.", 'neutral', { actor: 'player', items: ['MIRROR'] }),
    p('One look. Just one look.', 'neutral', { actor: 'player', items: ['MIRROR'] }),
    p('Show me the truth.', 'bravado', { actor: 'player', items: ['MIRROR'] }),
    d("Watch close, idiot. Checking what's hiding in here.", 'mocking', { actor: 'dealer', items: ['MIRROR'] }),
    d("Eyes up. This part's not for you.", 'cold', { actor: 'dealer', items: ['MIRROR'] }),
    d('Little glass never hurt a gambler.', 'cold', { actor: 'dealer', items: ['MIRROR'] }),
    // PLIERS
    p('Prying this one out by hand.', 'neutral', { actor: 'player', items: ['PLIERS'] }),
    p('Out. Not letting this one through.', 'bravado', { actor: 'player', items: ['PLIERS'] }),
    p("Hope I don't regret this.", 'fear', { actor: 'player', items: ['PLIERS'] }),
    d('Tossing this junk before it wastes my time.', 'cold', { actor: 'dealer', items: ['PLIERS'] }),
    d("Bit of housekeeping. Don't touch.", 'cold', { actor: 'dealer', items: ['PLIERS'] }),
    d("That one's mine. Wouldn't want you getting it.", 'cold', { actor: 'dealer', items: ['PLIERS'] }),
    // WHISKEY
    p('Need a burn. Anything to stop the shaking.', 'fear', { actor: 'player', items: ['WHISKEY'] }),
    p('Swallow of courage. Bad courage.', 'bravado', { actor: 'player', items: ['WHISKEY'] }),
    p('Medicine. Bottled. Cheap.', 'neutral', { actor: 'player', items: ['WHISKEY'] }),
    d('Top-shelf rotgut. Cheers to your funeral.', 'mocking', { actor: 'dealer', items: ['WHISKEY'] }),
    d('To your health. Oh wait. Not yours.', 'mocking', { actor: 'dealer', items: ['WHISKEY'] }),
    d("Drink? You should try one. Last one's free.", 'cold', { actor: 'dealer', items: ['WHISKEY'] }),
    // TOURNIQUET
    p('Cinched tight. Not bleeding out on this chair.', 'neutral', { actor: 'player', items: ['TOURNIQUET'] }),
    p("Pull it tight. Next hit does half. That's the plan.", 'neutral', { actor: 'player', items: ['TOURNIQUET'] }),
    p('Strap on. Bite down.', 'bravado', { actor: 'player', items: ['TOURNIQUET'] }),
    d('Strapping up so I can keep beating you into the floor.', 'cold', { actor: 'dealer', items: ['TOURNIQUET'] }),
    d('Brace for impact. Mine, mostly.', 'cold', { actor: 'dealer', items: ['TOURNIQUET'] }),
    d('Cautious, right? Nah. Practical.', 'cold', { actor: 'dealer', items: ['TOURNIQUET'] }),
    // PENTAGRAM
    p("I bleed, we trade what's left.", 'bravado', { actor: 'player', items: ['PENTAGRAM'] }),
    p("Swap. Whatever he's got, I'm taking.", 'bravado', { actor: 'player', items: ['PENTAGRAM'] }),
    p("Dark bargain. Let's see who's cursed.", 'fear', { actor: 'player', items: ['PENTAGRAM'] }),
    d("Let's swap pulses, moron. Watch your gauge drop.", 'mocking', { actor: 'dealer', items: ['PENTAGRAM'] }),
    d('Blood for blood. I always win those.', 'cold', { actor: 'dealer', items: ['PENTAGRAM'] }),
    d("Gimme your pulse. You get mine. You won't like it.", 'cold', { actor: 'dealer', items: ['PENTAGRAM'] }),
    // CIGARETTE
    p('Need a drag. Steady my wrist.', 'neutral', { actor: 'player', items: ['CIGARETTE'] }),
    p('Smoke. Slow breath. Slow hands.', 'relief', { actor: 'player', items: ['CIGARETTE'] }),
    p('One cigarette. Twenty seconds of invincible.', 'bravado', { actor: 'player', items: ['CIGARETTE'] }),
    d('Nicotine keeps me sharp while you fall apart.', 'cold', { actor: 'dealer', items: ['CIGARETTE'] }),
    d('Light it for me, will ya. Nah. Never mind.', 'mocking', { actor: 'dealer', items: ['CIGARETTE'] }),
    d('A smoke. Only vice I can afford.', 'cold', { actor: 'dealer', items: ['CIGARETTE'] }),
    // SCALPEL
    p('Shorter barrel. No missing at this range.', 'bravado', { actor: 'player', items: ['SCALPEL'] }),
    p('Take the front end off. Make it count.', 'bravado', { actor: 'player', items: ['SCALPEL'] }),
    p("Surgical. Don't think about it.", 'fear', { actor: 'player', items: ['SCALPEL'] }),
    d('Cutting the front end off. Twice the hole in your chest.', 'cold', { actor: 'dealer', items: ['SCALPEL'] }),
    d('Little surgery. Hold still, now.', 'mocking', { actor: 'dealer', items: ['SCALPEL'] }),
    d('Short barrel. Short future.', 'cold', { actor: 'dealer', items: ['SCALPEL'] }),
    // DEFIBRILLATOR
    p('Jolt the heart back in rhythm.', 'neutral', { actor: 'player', items: ['DEFIBRILLATOR'] }),
    p("Clear. Please don't kill me.", 'fear', { actor: 'player', items: ['DEFIBRILLATOR'] }),
    p('Electric. Bad idea. Best idea.', 'bravado', { actor: 'player', items: ['DEFIBRILLATOR'] }),
    d("Bit of copper juice. Thought I'd go down that easy?", 'mocking', { actor: 'dealer', items: ['DEFIBRILLATOR'] }),
    d("Hold your breath. This one's loud.", 'cold', { actor: 'dealer', items: ['DEFIBRILLATOR'] }),
    d("Charged. Don't touch the table.", 'cold', { actor: 'dealer', items: ['DEFIBRILLATOR'] }),
    // MEDKIT
    p("Patching up. I'm walking outta here.", 'bravado', { actor: 'player', items: ['MEDKIT'] }),
    p('Clean, wrap, move. Quick.', 'neutral', { actor: 'player', items: ['MEDKIT'] }),
    p('Gauze and prayer.', 'neutral', { actor: 'player', items: ['MEDKIT'] }),
    d('Good as new. Now look at your side of the table. All blood.', 'mocking', { actor: 'dealer', items: ['MEDKIT'] }),
    d('Hang on. Be right as rain in a sec.', 'cold', { actor: 'dealer', items: ['MEDKIT'] }),
    d("Thought I'd run outta supplies? Cute.", 'mocking', { actor: 'dealer', items: ['MEDKIT'] }),
    // SYRINGE
    p('Adrenaline. Straight in the chest.', 'bravado', { actor: 'player', items: ['SYRINGE'] }),
    p("Jab. Count to three. Don't look at the needle.", 'fear', { actor: 'player', items: ['SYRINGE'] }),
    p('Come on, heart. Come on.', 'fear', { actor: 'player', items: ['SYRINGE'] }),
    d('Quick hit in the ribs. Stay tuned, dead man.', 'mocking', { actor: 'dealer', items: ['SYRINGE'] }),
    d("Little chemistry. Should've taken the class.", 'cold', { actor: 'dealer', items: ['SYRINGE'] }),
    d('Adrenaline. Nothing like it.', 'cold', { actor: 'dealer', items: ['SYRINGE'] }),
    // RAZORBLADE
    p("Steel and blood. Let's heat up the odds.", 'bravado', { actor: 'player', items: ['RAZORBLADE'] }),
    p('Cut deep. Feed the iron.', 'fear', { actor: 'player', items: ['RAZORBLADE'] }),
    p('This is gonna hurt. Do it anyway.', 'fear', { actor: 'player', items: ['RAZORBLADE'] }),
    d('Little crimson tax. Spices up the next chamber.', 'cold', { actor: 'dealer', items: ['RAZORBLADE'] }),
    d('Blood on brass. You know how it goes.', 'cold', { actor: 'dealer', items: ['RAZORBLADE'] }),
    d("Watch this. Don't look away.", 'mocking', { actor: 'dealer', items: ['RAZORBLADE'] }),
  ],

  ITEM_RESULT: [
    // MIRROR results (player): informational, always forced by the caller
    p("Red primer, staring right back. Next one's live.", 'fear', { actor: 'player', items: ['MIRROR'], variant: ['live'] }),
    p("Live. Next one's live. Don't aim it at me.", 'fear', { actor: 'player', items: ['MIRROR'], variant: ['live'] }),
    p("There it's. Brass and powder. Live.", 'neutral', { actor: 'player', items: ['MIRROR'], variant: ['live'] }),
    p('Hot chamber. Glad I looked.', 'relief', { actor: 'player', items: ['MIRROR'], variant: ['live'] }),
    p('Empty air under the pin. Blank.', 'relief', { actor: 'player', items: ['MIRROR'], variant: ['blank'] }),
    p('Blank. Clean as a whistle. Can use that.', 'relief', { actor: 'player', items: ['MIRROR'], variant: ['blank'] }),
    p('Nothing in there. Safe. For now.', 'relief', { actor: 'player', items: ['MIRROR'], variant: ['blank'] }),
    p('Dead primer. Not even a spark. Free one.', 'bravado', { actor: 'player', items: ['MIRROR'], variant: ['blank'] }),
    p('Live under the hammer... and the glass just cooked another one hot.', 'fear', { actor: 'player', items: ['MIRROR'], variant: ['flipOtherLive'] }),
    p('Live one under the hammer, and the glass cooked another down the line. Great.', 'fear', { actor: 'player', items: ['MIRROR'], variant: ['flipOtherLive'] }),
    p("Current's a blank. But the glass turned a later one live.", 'fear', { actor: 'player', items: ['MIRROR'], variant: ['flipOtherBlank'] }),
    p('Blank under the hammer, but the glass warped a later one hot. Remember that.', 'neutral', { actor: 'player', items: ['MIRROR'], variant: ['flipOtherBlank'] }),
    p('Damn glass. Warped that blank into a live one.', 'fear', { actor: 'player', items: ['MIRROR'], variant: ['flipCurrent'] }),
    p('The blank under the hammer went hot. Great. Just great.', 'fear', { actor: 'player', items: ['MIRROR'], variant: ['flipCurrent'] }),
    p("Every round left in here's live. Every one.", 'fear', { actor: 'player', items: ['MIRROR'], variant: ['allLive'] }),
    p('All brass. Not a single empty. Great.', 'fear', { actor: 'player', items: ['MIRROR'], variant: ['allLive'] }),
    // MIRROR (dealer): deliberately vague, never reveals the shell
    d("Interesting... now I know exactly what's waiting.", 'cold', { actor: 'dealer', items: ['MIRROR'] }),
    d("Mm. Don't bother reading my face.", 'cold', { actor: 'dealer', items: ['MIRROR'] }),
    d("There. Now I know. You don't.", 'mocking', { actor: 'dealer', items: ['MIRROR'] }),
    d('Wish you could see what I just saw.', 'mocking', { actor: 'dealer', items: ['MIRROR'] }),
    // PLIERS (both): the ejected shell is on the table for everyone
    p("Live copper hit the wood. Could've ended me.", 'fear', { actor: 'player', items: ['PLIERS'], variant: ['live'] }),
    p('Live round. Out of the cylinder, off my back.', 'relief', { actor: 'player', items: ['PLIERS'], variant: ['live'] }),
    p('Just a dead blank. Gone.', 'neutral', { actor: 'player', items: ['PLIERS'], variant: ['blank'] }),
    p('A blank. Wasted the pliers on air.', 'neutral', { actor: 'player', items: ['PLIERS'], variant: ['blank'] }),
    d('Live shell on the table. Saves a mess.', 'cold', { actor: 'dealer', items: ['PLIERS'], variant: ['live'] }),
    d('A live one. Hate to waste you on it.', 'cold', { actor: 'dealer', items: ['PLIERS'], variant: ['live'] }),
    d('Wasted brass. Just a blank.', 'cold', { actor: 'dealer', items: ['PLIERS'], variant: ['blank'] }),
    d('A blank. Fine use of pliers, huh?', 'mocking', { actor: 'dealer', items: ['PLIERS'], variant: ['blank'] }),
    // WHISKEY
    p('Burns going down, steadies the ribs.', 'relief', { actor: 'player', items: ['WHISKEY'] }),
    p('Warm. A little better. Not much.', 'relief', { actor: 'player', items: ['WHISKEY'] }),
    d('Takes the sting right out.', 'cold', { actor: 'dealer', items: ['WHISKEY'] }),
    d('Smooth. You can have a sip. At the morgue.', 'mocking', { actor: 'dealer', items: ['WHISKEY'] }),
    // TOURNIQUET
    p('Locked tight. Ready for the kick.', 'neutral', { actor: 'player', items: ['TOURNIQUET'] }),
    p("Strap's on. One hit, half price.", 'bravado', { actor: 'player', items: ['TOURNIQUET'] }),
    d('Strapped and braced.', 'cold', { actor: 'dealer', items: ['TOURNIQUET'] }),
    d('There. A little bit safer than you.', 'mocking', { actor: 'dealer', items: ['TOURNIQUET'] }),
    // PENTAGRAM
    p("What's yours is mine now. Check the gauge.", 'bravado', { actor: 'player', items: ['PENTAGRAM'] }),
    p('Our blood just changed hands.', 'neutral', { actor: 'player', items: ['PENTAGRAM'] }),
    d('Our blood just changed hands.', 'cold', { actor: 'dealer', items: ['PENTAGRAM'] }),
    d('Look at the gauge. Take your time.', 'mocking', { actor: 'dealer', items: ['PENTAGRAM'] }),
    // CIGARETTE
    p("Smoke hits deep. Hands aren't shaking anymore.", 'relief', { actor: 'player', items: ['CIGARETTE'] }),
    p('Twenty seconds of calm. Spend them well.', 'bravado', { actor: 'player', items: ['CIGARETTE'] }),
    d("Breathe it in. Won't flinch on the next shot.", 'cold', { actor: 'dealer', items: ['CIGARETTE'] }),
    d('Smoke. Best medicine for thin patience.', 'cold', { actor: 'dealer', items: ['CIGARETTE'] }),
    // SCALPEL
    p('Sawn flush. Next live one tears double.', 'bravado', { actor: 'player', items: ['SCALPEL'] }),
    p("Barrel's short. Next one's gonna hurt.", 'bravado', { actor: 'player', items: ['SCALPEL'] }),
    d('Shorter barrel. Nowhere to duck.', 'cold', { actor: 'dealer', items: ['SCALPEL'] }),
    d("Done. Next one's double. Count your blessings.", 'cold', { actor: 'dealer', items: ['SCALPEL'] }),
    // DEFIBRILLATOR
    p("Chest feels scorched, but I'm still awake.", 'relief', { actor: 'player', items: ['DEFIBRILLATOR'] }),
    p("Hearts aren't supposed to do that. Works, though.", 'relief', { actor: 'player', items: ['DEFIBRILLATOR'] }),
    d('Burns like wire, keeps the pulse running.', 'cold', { actor: 'dealer', items: ['DEFIBRILLATOR'] }),
    d('There. Bit less of me. Still more than you.', 'mocking', { actor: 'dealer', items: ['DEFIBRILLATOR'] }),
    // MEDKIT
    p('Wounds sealed. Back on even footing.', 'relief', { actor: 'player', items: ['MEDKIT'] }),
    p("Patched, stitched. Best I'm gonna get.", 'relief', { actor: 'player', items: ['MEDKIT'] }),
    d("Cleaned up. Let's finish this.", 'cold', { actor: 'dealer', items: ['MEDKIT'] }),
    d('Back to full. Imagine my mood.', 'mocking', { actor: 'dealer', items: ['MEDKIT'] }),
    // SYRINGE
    p('Pulse hammering. Back in it.', 'bravado', { actor: 'player', items: ['SYRINGE'] }),
    p("Heart's racing. Alive. Very alive.", 'relief', { actor: 'player', items: ['SYRINGE'] }),
    d('That woke the blood right back up.', 'cold', { actor: 'dealer', items: ['SYRINGE'] }),
    d('Better. Way better. Maybe you should try one.', 'mocking', { actor: 'dealer', items: ['SYRINGE'] }),
    // RAZORBLADE
    p('Stings like hell... drip it right onto the brass.', 'fear', { actor: 'player', items: ['RAZORBLADE'], variant: ['cut'] }),
    p("Steel bites. Warm blood. Don't drop the blade.", 'fear', { actor: 'player', items: ['RAZORBLADE'], variant: ['cut'] }),
    p("Already live. Now it'll hit twice as hard.", 'bravado', { actor: 'player', items: ['RAZORBLADE'], variant: ['live'] }),
    p("Blood sealed the primer. Blank's live now.", 'fear', { actor: 'player', items: ['RAZORBLADE'], variant: ['blank'] }),
    d("Let's feed the iron a little red.", 'cold', { actor: 'dealer', items: ['RAZORBLADE'], variant: ['cut'] }),
    d('Not a flinch. Practice.', 'cold', { actor: 'dealer', items: ['RAZORBLADE'], variant: ['cut'] }),
    d('Already live. Double damage this pull.', 'cold', { actor: 'dealer', items: ['RAZORBLADE'], variant: ['live'] }),
    d('That blank just went live.', 'cold', { actor: 'dealer', items: ['RAZORBLADE'], variant: ['blank'] }),
  ],

  ITEM_FINISH: [
    d('Done stalling? Finger back on the trigger.', 'mocking', PLAYER_SIDE),
    d("Won't save you. Your move.", 'cold', PLAYER_SIDE),
    d('Enjoy the crutch while it lasts.', 'mocking', PLAYER_SIDE),
    d("Done? Good. Clock's still ticking.", 'cold', PLAYER_SIDE),
    d('Cute. Back to the iron.', 'cold', PLAYER_SIDE),
    d("Buying time doesn't make the drum any lighter.", 'mocking', { actor: 'player', moods: ['confident', 'cruel', 'cold'] }),
    d('Fine. You got your trinket. Now pull.', 'rattled', { actor: 'player', moods: ['rattled'] }),
    d('There. Neat and tidy. Where were we?', 'cold', DEALER_SIDE),
    d('Ignore that. Business as usual.', 'cold', DEALER_SIDE),
    d("Hands off. I'm not finished.", 'cold', DEALER_SIDE),
    p("That's done. Back to the gun.", 'neutral', PLAYER_SIDE),
    p('Okay. Whatever happens, happens.', 'fear', { actor: 'player', pHp: [0, 0.5] }),
    p('Good. One edge, at least.', 'bravado', PLAYER_SIDE),
  ],

  CONTINUE_TURN: [
    d("Dry click doesn't pay your debt. Keep pulling.", 'cold', { actor: 'player' }),
    d("Blank. Go again. If you've got the stomach.", 'mocking', { actor: 'player' }),
    d("Another turn on the house. Don't expect a third.", 'mocking', { actor: 'player', blankStreak: [1, 9] }),
    d("Pull again. Drum's hungry.", 'cold', { actor: 'player' }),
    d("You're thrilled. I can see it. Go on.", 'mocking', { actor: 'player', pHp: [0.6, 1] }),
    d('Hm. Still here. Keep going.', 'impressed', { actor: 'player', blankStreak: [2, 9] }),
    d('Still breathing. Your luck just ran out. I go again.', 'mocking', { actor: 'dealer' }),
    d('Empty air. Now it gets ugly.', 'cold', { actor: 'dealer' }),
    d("Blank. Again. I'd apologize if I meant it.", 'mocking', { actor: 'dealer' }),
    d('I keep the iron. You keep praying.', 'cold', { actor: 'dealer', moods: ['confident', 'cruel'] }),
    d('One more. Please. One more.', 'desperate', { actor: 'dealer', moods: ['rattled'] }),
    p('Again. Okay. Again.', 'neutral', { actor: 'player' }),
    p("Gun's still mine. Keep going.", 'bravado', { actor: 'player' }),
    p("He's keeping it. Course he's.", 'fear', { actor: 'dealer' }),
    p('Another turn for him. Great.', 'fear', { actor: 'dealer' }),
  ],

  IDLE: [
    d("Any day now. The street doesn't wait on cold feet.", 'mocking'),
    d('Ten seconds staring at that drum. Pull it or sit there all night.', 'mocking'),
    d("Quit sweating on the felt. You've got nerve or you don't.", 'cold'),
    d('My boys upstairs are getting bored. Pick it up.', 'cold'),
    d("{secs} seconds. I could've emptied two drums by now.", 'mocking', { hesitation: [5000, 99999] }),
    d("Take your time. Ledger's patient. I'm not.", 'cold'),
    d("Pray if you gotta. Praying's quiet. Praying's slow.", 'cold'),
    d("Choosing's the hard part. Why most don't.", 'mocking', { branch: 'REVAMPED' }),
    d("Still deciding? A coin'd be quicker.", 'mocking', { branch: 'REVAMPED' }),
    d("Stare at the cylinder all you want. It's not blinking first.", 'mocking'),
    d('Hurry up. I get paid by the hour, not by the mercy.', 'cold', { hesitation: [9000, 99999] }),
    d("Look at that. He's terrified. Small man, big chair.", 'cold', { moods: ['cruel'], pHp: [0, 0.5] }),
    d("No? Hm. Maybe I wouldn't hurry either.", 'rattled', { moods: ['rattled'] }),
    d("You're not gonna faint on my table, are you?", 'mocking', { pHp: [0, 0.4] }),
    d("That hand's shaking, runner. Getting loud.", 'mocking', { pHp: [0, 0.5], hesitation: [7000, 99999] }),
    p("Move. Move. Why aren't you moving?", 'fear'),
    p('Think. One shot. One decision.', 'neutral'),
    p("He's watching. Breathe. Pick it up.", 'fear'),
    p("{secs} seconds. That's a lifetime in here.", 'fear', { hesitation: [5000, 99999] }),
    p('No second chances if I get this wrong.', 'fear', { pHp: [0, 0.4] }),
    p('Just do it. Longer you stare, worse it gets.', 'bravado'),
    pd('Gimme a second.', 'bravado', ["You've used plenty. Take another.", 'cold']),
  ],

  CYLINDER_EMPTY: [
    d("Six chambers gone and you're still cluttering up my chair. Reloading.", 'mocking'),
    d("Drum's spent. Don't celebrate. Got plenty more brass in my pocket.", 'cold'),
    d('Empty. Hand me the box. Again.', 'cold'),
    d("That's all of it. Don't look so relieved.", 'mocking'),
    d('Spent. New drum. New chances. New ways to lose.', 'mocking'),
    d('Survived a drum. Congrats. Now do it again.', 'impressed', { moods: ['rattled', 'cold'] }),
    d('Done. That cylinder owes you nothing. Next one might.', 'cold', { moods: ['cruel', 'confident'] }),
    d("Spent... and I'm still here. Lemme reload. Think.", 'rattled', { moods: ['rattled'] }),
    p('Spent. Breathe while he loads.', 'relief'),
    p("Drum's dry. I'm alive. Nothing else matters yet.", 'relief', { pHp: [0, 0.5] }),
    p("New drum coming. Count 'em this time.", 'neutral'),
  ],

  DYING: [
    d("...You miserable bastard... take the case... my boys hear that door, you're dead...", 'desperate', { actor: 'dealer' }),
    d('...Alright... you earned it... grab the cash and run...', 'impressed', { actor: 'dealer' }),
    d("...Don't look so proud... somebody always collects... hnh...", 'desperate', { actor: 'dealer' }),
    d("...Take it. Take it all. Won't buy you the street...", 'desperate', { actor: 'dealer', moods: ['rattled'] }),
    d("...Should've shot you at the door...", 'desperate', { actor: 'dealer', moods: ['confident', 'cruel', 'cold'] }),
    d("...Funny. Thought I'd be... the one telling the story...", 'impressed', { actor: 'dealer', moods: ['rattled', 'cold'] }),
    d("Clean up this idiot's mess. Dump him by the docks.", 'cold', { actor: 'player' }),
    d("All that swagger for nothing. Ledger's closed.", 'mocking', { actor: 'player' }),
    d("Sixty grand didn't buy you a miracle. Shame.", 'cold', { actor: 'player', moods: ['cruel', 'confident'] }),
    d('Three bricks short. Now a runner short.', 'cold', { actor: 'player' }),
    d("Almost, runner. Almost isn't currency.", 'impressed', { actor: 'player', moods: ['rattled', 'cold'] }),
    d('Somebody mop that up before sunrise.', 'cold', { actor: 'player' }),
    p('...No... not like this... not for three bricks...', 'fear', { actor: 'player' }),
    p("...Cold. It's so cold...", 'fear', { actor: 'player' }),
    p('...Should have run... should have run...', 'fear', { actor: 'player', pHp: [0, 0.4] }),
  ],

  VICTORY: [
    p("He's down. The case. Grab the case.", 'relief'),
    p("Sixty grand. Three bricks paid. Walk. Don't run.", 'relief'),
    p("Alive. I'm alive. Don't look back.", 'relief'),
    p('Get the case. Get out. Think later.', 'bravado'),
    p("His boys'll be here soon. Move.", 'fear'),
    p('Hands still shaking. They can shake in the car.', 'relief'),
    p('Never again. Never again. Never again.', 'fear', { pHp: [0, 0.4] }),
    p('One for the ledger. Not mine.', 'bravado', { pHp: [0.5, 1] }),
    p('Easy money. Easy, my ass.', 'bravado', { difficulty: ['NORMAL'] }),
    p("Nightmare table, and I'm the one standing. Nobody's gonna believe it.", 'bravado', { difficulty: ['NIGHTMARE'] }),
  ],

  SHOP: [
    d("Spending blood already? Smart. It doesn't keep.", 'mocking', { actor: 'player' }),
    d('A {item} for {cost}. Paying for hope, runner.', 'mocking', { actor: 'player' }),
    d("Buy what you like. Dead men can't carry it.", 'cold', { actor: 'player' }),
    d('Oh, a {item}. Careful, it bites.', 'cold', { actor: 'player' }),
    d("Pay up, runner. Nothing's free in here. Not even fear.", 'cold', { actor: 'player' }),
    d('Good taste in tools. Lousy taste in tables.', 'mocking', { actor: 'player' }),
    d("Another {item}. Fine. I'll see it coming.", 'rattled', { actor: 'player', moods: ['rattled'] }),
    p('{item}. {cost} of blood well spent. Maybe.', 'neutral', { actor: 'player' }),
    p("Spend it now. Dead men don't need blood.", 'bravado', { actor: 'player' }),
    p("That's the {item}. Hope it's enough.", 'fear', { actor: 'player' }),
    p("Every item's a bet. This one? I like it.", 'bravado', { actor: 'player' }),
  ],

  // ------------------------------------------------------------------ exploration
  EXPLORE_SPAWN: [
    q('YOU', "Dock shipment came up three bricks short. His runners vanished, and now my name's on the ledger.", undefined,
      ['YOU', "He's holed up behind the steel door in back. Survive his table, take the cash, get out before the heat closes in."]),
    q('YOU', "Three bricks short and my name on the ledger. Funny how fast a runner's luck turns.", undefined,
      ['YOU', "The Dealer's behind the steel door at the back of the club. Beat his game, take the case, walk out. That's the plan."]),
    q('YOU', 'Bass loud enough to bury a gunshot. Good. Bad. Both.', undefined,
      ['YOU', 'Three bricks went missing off the dock run. Somebody pays tonight. Might as well be him.']),
    q('YOU', 'Neon, sweat, sub-bass. And somewhere behind it all, a guy who wants his money.', undefined,
      ['YOU', 'Three bricks short. Sixty grand in a black case. One steel door at the end of the hall.']),
    q('YOU', "Nightmare table, they say. Tonight I find out if it's just a rumor.", { difficulty: ['NIGHTMARE', 'VERY_HARD'] },
      ['YOU', 'Three bricks short. Steel door at the back. One way in, one way out.']),
  ],

  EXPLORE_CORRIDOR: [
    q('ENFORCER', "End of the hall. Heavy steel door. Don't keep him waiting. He's already in a mood."),
    q('ENFORCER', "Straight on. Steel door. Knock if you want. He won't answer."),
    q('ENFORCER', 'Hands out of your pockets. He likes his runners nervous and unarmed.'),
    q('YOU', "Colder back here. Music's thinning out. Door at the end."),
    q('ENFORCER', 'Last chance to turn around. No? Then walk.'),
  ],

  EXPLORE_DOOR: [
    q('THE DEALER', 'Shut that door behind you. Sit before your knees give out.'),
    q('THE DEALER', 'Close it. Whatever followed you in, it stays out of my room.'),
    q('THE DEALER', "Don't stand there like a coat rack. Sit.", undefined, ['YOU', 'The door clanks shut behind me. No turning back now.']),
    q('THE DEALER', "Bolt it. Good. Now it's just you, me, and the odds."),
  ],

  EXPLORE_SEATED: [
    q('THE DEALER', "Three keys short and you still walked in here. Nervy. Sixty grand's sitting in that case. Earn your pulse or bleed on my floor."),
    q('THE DEALER', 'Pull the chair in. Sixty grand, three bricks, six chambers. It all adds up. Eventually.'),
    q('THE DEALER', "You've heard the rules. I'm not repeating them. Mistakes tonight? Permanent.", undefined,
      ['YOU', 'Sixty grand in the case. Cold stare across the table. Here we go.']),
    q('THE DEALER', "Sit. Case is yours if you outlast me. That's the only rule worth knowing."),
    q('THE DEALER', "Look at you. Three bricks short and barely sweating. Let's see how long that lasts.", { difficulty: ['NIGHTMARE', 'VERY_HARD'] }),
  ],

  NPC_CHATTER: [
    // LOOKOUT
    n("Keep your head down. Word is somebody skimmed half a brick off tonight's run.", 'neutral', { role: ['LOOKOUT'] }),
    n('Two streets over, unmarked cruisers already swept the alley. Settle up fast.', 'neutral', { role: ['LOOKOUT'] }),
    n("See the guy by the stairs? Keeps counting the exits. Don't be that guy.", 'neutral', { role: ['LOOKOUT'] }),
    n("Headlights've been circling the block for an hour. Could be nothing.", 'neutral', { role: ['LOOKOUT'], totalTalks: [2, 99] }),
    n('I watch the door. Door watches me. Nobody gets in without me knowing.', 'neutral', { role: ['LOOKOUT'] }),
    n("Whatever he asked you for, it's no favor. Remember that.", 'neutral', { role: ['LOOKOUT'], difficulty: ['HARD', 'VERY_HARD', 'NIGHTMARE'] }),
    n('You again? Move along before I gotta remember your face.', 'neutral', { role: ['LOOKOUT'], talks: [2, 99] }),
    n("Third time you've bugged me. Buy something or beat it.", 'neutral', { role: ['LOOKOUT'], talks: [3, 99] }),
    n('Three bricks short, huh? Whole street knows. Good luck.', 'neutral', { role: ['LOOKOUT'], totalTalks: [1, 99] }),
    // BARTENDER
    n('Last runner who tried talking his way out? Never made it past the VIP pillar.', 'neutral', { role: ['BARTENDER'] }),
    n('Keep walking past the dancefloor. Red light, back corner.', 'neutral', { role: ['BARTENDER'] }),
    n("I pour. I don't listen. Pay for the first, forget the second.", 'neutral', { role: ['BARTENDER'] }),
    n("Whiskey's cheaper than a funeral. For now.", 'neutral', { role: ['BARTENDER'] }),
    n('You look like you need a drink. Or more than a drink.', 'neutral', { role: ['BARTENDER'] }),
    n("Back room's quiet tonight. Never a good sign.", 'neutral', { role: ['BARTENDER'], totalTalks: [2, 99] }),
    n('Nothing on the house for you. Not that kind of bar.', 'neutral', { role: ['BARTENDER'], talks: [2, 99] }),
    n("Still here? Table's waiting. The glasses aren't.", 'neutral', { role: ['BARTENDER'], talks: [2, 99] }),
    n("They go in loud and come out quiet. Mostly they don't come out.", 'neutral', { role: ['BARTENDER'], difficulty: ['NIGHTMARE', 'VERY_HARD'] }),
    // HUSTLER
    n('Saw his crew pack sixty grand into a black case back there. Heavy stakes tonight.', 'neutral', { role: ['HUSTLER'] }),
    n('No one hears a .38 through twelve thousand watts of sub-bass.', 'neutral', { role: ['HUSTLER'] }),
    n('Could use a runner like you. Dumb, desperate, cheap.', 'neutral', { role: ['HUSTLER'] }),
    n('Bet the house on the Dealer. Everybody does. Nobody collects.', 'neutral', { role: ['HUSTLER'] }),
    n("Word is the case is rigged. Wouldn't bet against a rigged case.", 'neutral', { role: ['HUSTLER'], totalTalks: [2, 99] }),
    n("Everybody's got a price. Yours is three bricks, apparently.", 'neutral', { role: ['HUSTLER'], totalTalks: [1, 99] }),
    n('Back again? Buy a line or beat it.', 'neutral', { role: ['HUSTLER'], talks: [2, 99] }),
    n('Told you. Nobody leaves with the case. Odds are odds.', 'neutral', { role: ['HUSTLER'], talks: [2, 99] }),
    n('A bet on you? Fine. Two to one. I take the one.', 'neutral', { role: ['HUSTLER'], difficulty: ['HARD', 'VERY_HARD', 'NIGHTMARE'] }),
    // ENFORCER
    n("Back hallway, heavy steel door. Hands where I can see 'em.", 'neutral', { role: ['ENFORCER'] }),
    n("You owe him product or blood. Either way, you're playing.", 'neutral', { role: ['ENFORCER'] }),
    n("Every runner walks in with a plan. Walks out with a story. Or doesn't.", 'neutral', { role: ['ENFORCER'] }),
    n("I'm not here to hurt you. I'm here so you don't leave early.", 'neutral', { role: ['ENFORCER'] }),
    n('Stand up straight. Nobody respects a slouch.', 'neutral', { role: ['ENFORCER'], totalTalks: [2, 99] }),
    n("Quit stalling. Door's that way. So's your debt.", 'neutral', { role: ['ENFORCER'], talks: [2, 99] }),
    n("Third time. Courage or stupidity? Don't answer. Walk.", 'neutral', { role: ['ENFORCER'], talks: [3, 99] }),
    n('Long table. Few have the stomach for all of it.', 'neutral', { role: ['ENFORCER'], difficulty: ['NIGHTMARE', 'VERY_HARD'] }),
    // PATRON
    n("Don't stare at me, man. Keep moving.", 'neutral', { role: ['PATRON'] }),
    n("Lights are burning my eyes out. Off the floor if you're not buying.", 'neutral', { role: ['PATRON'] }),
    n('Heard shots from that back room last month. Management just cranked the bass.', 'neutral', { role: ['PATRON'] }),
    n("Didn't see a thing. Never do. That's how I stay a regular.", 'neutral', { role: ['PATRON'] }),
    n("Somebody paid for the whole floor tonight. Nobody's asking why.", 'neutral', { role: ['PATRON'] }),
    n('Going back there? Tip the bartender first. Might help.', 'neutral', { role: ['PATRON'] }),
    n('Is it hot in here or is it just the sixty grand?', 'neutral', { role: ['PATRON'], totalTalks: [1, 99] }),
    n("Don't look at me. I'm a ghost. Please, be a ghost too.", 'neutral', { role: ['PATRON'], talks: [2, 99] }),
    n('Told you already. I know nothing. Nothing!', 'neutral', { role: ['PATRON'], talks: [2, 99] }),
    n("You keep talking to everybody. That's how they remember you.", 'neutral', { role: ['PATRON'], totalTalks: [4, 99] }),
    n('Three bricks? Hah. I once lost four and lived.', 'neutral', { role: ['PATRON'], totalTalks: [2, 99] }),
    n('Pretty sure he wants the case back more than the bricks.', 'neutral', { role: ['PATRON'], totalTalks: [3, 99] }),
    n('Wish I had your nerve. Or your death wish. Hard to tell which.', 'neutral', { role: ['PATRON'], difficulty: ['NIGHTMARE', 'VERY_HARD'] }),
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
