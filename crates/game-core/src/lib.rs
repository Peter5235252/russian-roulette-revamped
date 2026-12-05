//! Deterministic, browser-independent game rules.
//!
//! Animation, rendering, audio, input and persistence stay in the browser layer.
//! This crate owns rule outcomes so the same requests can be tested natively and
//! evaluated by the WebAssembly build.

use serde::{Deserialize, Serialize};
use thiserror::Error;

mod classic_dealer;
pub use classic_dealer::{decide_classic_dealer_move, ClassicDealerInput, DealerDecision};

pub const CYLINDER_SIZE: usize = 6;
const MAX_ITEMS_PER_ROLL: usize = 16;
const MAX_FLOATS_PER_ROLL: usize = 64;
pub const API_VERSION: u32 = 2;
const BASE_DAMAGE: i32 = 35;

// ---------------------------------------------------------------------------
// Balance knobs, tuned with `npm run sim:balance` (scripts/balance-sim.mjs).
// Keep the item descriptions in src/gameData.ts, the README item table and the
// tests in step when one of these changes.
// ---------------------------------------------------------------------------
pub const WHISKEY_HEAL: i32 = 20;
pub const SYRINGE_HEAL: i32 = 50;
pub const DEFIBRILLATOR_HEAL: i32 = 40;
pub const DEFIBRILLATOR_MAX_HEALTH_BURN: i32 = 10;
pub const PLIERS_HEALTH_COST: i32 = 5;
pub const RAZORBLADE_HEALTH_COST: i32 = 10;
/// Share of every incoming hit a lit cigarette absorbs.
pub const CIGARETTE_REDUCTION_PERCENT: i32 = 40;
pub const CIGARETTE_DURATION_MS: u64 = 20_000;
/// Blood paid to the player for a blank / a survived live hit in Classic mode.
pub const CLASSIC_BLOOD_PER_SAFE_SHOT: i32 = 5;

#[derive(Debug, Error, PartialEq, Eq)]
pub enum GameError {
    #[error("the cylinder must contain exactly {CYLINDER_SIZE} chambers")]
    InvalidCylinderSize,
    #[error("the current chamber index is outside the cylinder")]
    InvalidChamberIndex,
    #[error("no shell is available in the current chamber")]
    CurrentChamberSpent,
    #[error("the requested inventory item does not exist")]
    MissingItem,
    #[error("the scalpel is not available in classic mode")]
    ClassicScalpel,
    #[error("the requested roll count is too large")]
    InvalidCount,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum Difficulty {
    Normal,
    Hard,
    VeryHard,
    Nightmare,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum GameBranch {
    Classic,
    Revamped,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Participant {
    Player,
    Dealer,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ItemType {
    Mirror,
    Pliers,
    Whiskey,
    Tourniquet,
    Pentagram,
    Cigarette,
    Scalpel,
    Defibrillator,
    Syringe,
    Razorblade,
    Medkit,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Chamber {
    pub is_live: bool,
    pub is_spent: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub is_ejected: Option<bool>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayerState {
    pub health: i32,
    pub max_health: i32,
    pub items: Vec<ItemType>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RoundRequest {
    pub difficulty: Difficulty,
    pub branch: GameBranch,
    /// A caller-owned state for the deterministic PRNG. The response contains
    /// the next state so a scenario can be reproduced exactly.
    pub seed: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RoundResult {
    pub chambers: Vec<Chamber>,
    pub live_count: usize,
    pub next_seed: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ShotRequest {
    pub branch: GameBranch,
    pub difficulty: Difficulty,
    pub chambers: Vec<Chamber>,
    pub current_chamber_index: usize,
    pub player: PlayerState,
    pub dealer: PlayerState,
    pub shooter: Participant,
    pub target: Participant,
    pub double_damage_active: Option<Participant>,
    pub player_damage_reduction_active: bool,
    pub dealer_damage_reduction_active: bool,
    /// A tourniquet is pending on the player: the next live hit is halved.
    #[serde(default)]
    pub player_halve_next_hit: bool,
    #[serde(default)]
    pub dealer_halve_next_hit: bool,
    pub blood_currency: i32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ShotResult {
    pub chambers: Vec<Chamber>,
    pub player: PlayerState,
    pub dealer: PlayerState,
    pub chamber_was_live: bool,
    pub effective_target: Participant,
    pub damage: i32,
    pub double_damage_active: Option<Participant>,
    pub blood_currency: i32,
    pub retaliation_active: bool,
    pub retains_turn: bool,
    /// Remaining pending-tourniquet flags after the shot. A live hit consumes
    /// the flag of the participant that was hit; blanks never consume it.
    pub player_halve_next_hit: bool,
    pub dealer_halve_next_hit: bool,
    /// Every chamber is spent; the caller must reload the cylinder.
    pub cylinder_empty: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ItemRequest {
    pub branch: GameBranch,
    pub chambers: Vec<Chamber>,
    pub current_chamber_index: usize,
    pub player: PlayerState,
    pub dealer: PlayerState,
    pub user: Participant,
    pub item_index: usize,
    pub double_damage_active: Option<Participant>,
    pub player_damage_reduction_end: Option<u64>,
    pub dealer_damage_reduction_end: Option<u64>,
    #[serde(default)]
    pub player_halve_next_hit: bool,
    #[serde(default)]
    pub dealer_halve_next_hit: bool,
    /// Browser time is intentionally injected rather than read from a global,
    /// making timing rules reproducible in native tests.
    pub now_ms: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ItemResult {
    pub chambers: Vec<Chamber>,
    pub current_chamber_index: usize,
    pub player: PlayerState,
    pub dealer: PlayerState,
    pub double_damage_active: Option<Participant>,
    pub player_damage_reduction_end: Option<u64>,
    pub dealer_damage_reduction_end: Option<u64>,
    /// `None` means the item did not disclose a shell to the dealer.
    pub dealer_known_shell: Option<bool>,
    pub player_halve_next_hit: bool,
    pub dealer_halve_next_hit: bool,
    /// Every chamber is spent (for example after pliers ejected the last
    /// shell); the caller must reload the cylinder.
    pub cylinder_empty: bool,
    pub item: ItemType,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DropRequest {
    pub difficulty: Difficulty,
    pub branch: GameBranch,
    pub recipient: Participant,
    pub count: usize,
    pub seed: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DropResult {
    pub items: Vec<ItemType>,
    pub next_seed: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FloatRequest {
    pub count: usize,
    pub seed: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FloatResult {
    /// Uniform values in `[0, 1)`.
    pub values: Vec<f64>,
    pub next_seed: u32,
}

/// Rolls inventory drops with the same rarity weights and item pools as the
/// original browser table. Each drop consumes one roll for rarity and one for
/// the item within the pool, advancing the shared seed chain.
pub fn roll_item_drops(request: DropRequest) -> Result<DropResult, GameError> {
    if request.count > MAX_ITEMS_PER_ROLL {
        return Err(GameError::InvalidCount);
    }
    let mut rng = XorShift32::new(request.seed);
    let [common, uncommon, rare, _exotic] = drop_weights(request.recipient, request.difficulty);
    let uncommon_pool: &[ItemType] = match request.branch {
        GameBranch::Classic => &[ItemType::Tourniquet, ItemType::Cigarette],
        GameBranch::Revamped => &[ItemType::Tourniquet, ItemType::Cigarette, ItemType::Scalpel],
    };
    const COMMON_POOL: &[ItemType] = &[ItemType::Mirror, ItemType::Pliers, ItemType::Whiskey];
    const RARE_POOL: &[ItemType] = &[ItemType::Pentagram, ItemType::Defibrillator];
    const EXOTIC_POOL: &[ItemType] = &[ItemType::Syringe, ItemType::Razorblade, ItemType::Medkit];

    let mut items = Vec::with_capacity(request.count);
    for _ in 0..request.count {
        let roll = rng.range(0, 100) as u32;
        let pool = if roll < common {
            COMMON_POOL
        } else if roll < common + uncommon {
            uncommon_pool
        } else if roll < common + uncommon + rare {
            RARE_POOL
        } else {
            EXOTIC_POOL
        };
        items.push(pool[rng.range(0, pool.len())]);
    }
    Ok(DropResult {
        items,
        next_seed: rng.state,
    })
}

/// Draws uniform floats from the seed chain for callers that need extra
/// reproducible randomness (for example probabilistic dealer gates).
pub fn roll_floats(request: FloatRequest) -> Result<FloatResult, GameError> {
    if request.count > MAX_FLOATS_PER_ROLL {
        return Err(GameError::InvalidCount);
    }
    let mut rng = XorShift32::new(request.seed);
    let values = (0..request.count).map(|_| rng.next_unit()).collect();
    Ok(FloatResult {
        values,
        next_seed: rng.state,
    })
}

/// Percent weights `[common, uncommon, rare, exotic]`.
fn drop_weights(recipient: Participant, difficulty: Difficulty) -> [u32; 4] {
    match (recipient, difficulty) {
        (Participant::Player, Difficulty::Normal) => [45, 35, 15, 5],
        (Participant::Player, Difficulty::Hard) => [52, 30, 13, 5],
        (Participant::Player, Difficulty::VeryHard) => [56, 27, 12, 5],
        (Participant::Player, Difficulty::Nightmare) => [54, 28, 13, 5],
        (Participant::Dealer, Difficulty::Normal) => [58, 30, 9, 3],
        (Participant::Dealer, Difficulty::Hard) => [45, 34, 15, 6],
        (Participant::Dealer, Difficulty::VeryHard) => [38, 35, 18, 9],
        (Participant::Dealer, Difficulty::Nightmare) => [34, 34, 22, 10],
    }
}

fn all_spent(chambers: &[Chamber]) -> bool {
    chambers.iter().all(|chamber| chamber.is_spent)
}

/// Creates a six-round cylinder using the same difficulty ranges as the
/// browser game, but with explicit deterministic randomness.
pub fn create_round(request: RoundRequest) -> Result<RoundResult, GameError> {
    let mut rng = XorShift32::new(request.seed);
    let live_count = match (request.branch, request.difficulty) {
        (GameBranch::Classic, Difficulty::Normal) => rng.range_inclusive(1, 2),
        (GameBranch::Classic, Difficulty::Hard) => rng.range_inclusive(1, 3),
        (GameBranch::Classic, Difficulty::VeryHard) => rng.range_inclusive(2, 4),
        (GameBranch::Classic, Difficulty::Nightmare) => rng.range_inclusive(2, 5),
        (GameBranch::Revamped, Difficulty::Normal) => rng.range_inclusive(1, 3),
        (GameBranch::Revamped, Difficulty::Hard) => rng.range_inclusive(1, 4),
        (GameBranch::Revamped, Difficulty::VeryHard) => rng.range_inclusive(2, 4),
        (GameBranch::Revamped, Difficulty::Nightmare) => rng.range_inclusive(2, 5),
    };

    let mut chambers = vec![blank_chamber(); CYLINDER_SIZE];
    let mut placed = 0;
    while placed < live_count {
        let index = rng.range(0, CYLINDER_SIZE);
        if !chambers[index].is_live {
            chambers[index].is_live = true;
            placed += 1;
        }
    }

    Ok(RoundResult {
        chambers,
        live_count,
        next_seed: rng.state,
    })
}

/// Resolves the game-rule outcome of pulling the trigger. It does not advance
/// the cylinder; the presentation layer owns animation timing and advances only
/// after the trigger sequence has completed.
pub fn resolve_shot(mut request: ShotRequest) -> Result<ShotResult, GameError> {
    validate_cylinder(&request.chambers, request.current_chamber_index)?;
    let chamber = request.chambers[request.current_chamber_index].clone();
    if chamber.is_spent {
        return Err(GameError::CurrentChamberSpent);
    }

    request.chambers[request.current_chamber_index].is_spent = true;
    request.chambers[request.current_chamber_index].is_ejected = Some(false);
    let cylinder_empty = all_spent(&request.chambers);

    let effective_target = match request.branch {
        GameBranch::Classic => request.shooter,
        GameBranch::Revamped => request.target,
    };
    let mut currency = request.blood_currency;
    let was_double = request.double_damage_active == Some(request.shooter);
    // Every trigger pull consumes a pending double-damage effect, including a blank.
    let next_double_damage = None;

    if !chamber.is_live {
        if request.branch == GameBranch::Classic {
            if request.shooter == Participant::Player {
                currency += CLASSIC_BLOOD_PER_SAFE_SHOT;
            }
        } else if request.shooter == Participant::Player && effective_target == Participant::Player
        {
            currency += 5;
        }

        return Ok(ShotResult {
            chambers: request.chambers,
            player: request.player,
            dealer: request.dealer,
            chamber_was_live: false,
            effective_target,
            damage: 0,
            double_damage_active: next_double_damage,
            blood_currency: currency,
            retaliation_active: request.branch == GameBranch::Revamped
                && request.shooter == Participant::Player
                && effective_target == Participant::Dealer,
            retains_turn: request.branch == GameBranch::Revamped
                && effective_target == request.shooter,
            player_halve_next_hit: request.player_halve_next_hit,
            dealer_halve_next_hit: request.dealer_halve_next_hit,
            cylinder_empty,
        });
    }

    let mut damage = base_shot_damage(
        request.branch,
        request.difficulty,
        request.shooter,
        effective_target,
    );
    if was_double {
        damage *= 2;
    }
    // A pending tourniquet halves the hit (rounding up) before the cigarette.
    let halved = match effective_target {
        Participant::Player => request.player_halve_next_hit,
        Participant::Dealer => request.dealer_halve_next_hit,
    };
    if halved {
        damage = (damage + 1) / 2;
    }
    let protected = match effective_target {
        Participant::Player => request.player_damage_reduction_active,
        Participant::Dealer => request.dealer_damage_reduction_active,
    };
    if protected {
        damage = cigarette_reduced(damage);
    }
    // Nightmare: the Dealer cannot one-shot a player above one base hit of
    // health in Revamped, even with doubled damage; they are left on 5 HP.
    if request.branch == GameBranch::Revamped
        && request.difficulty == Difficulty::Nightmare
        && request.shooter == Participant::Dealer
        && effective_target == Participant::Player
        && request.player.health > BASE_DAMAGE
        && damage >= request.player.health
    {
        damage = request.player.health - 5;
    }

    match effective_target {
        Participant::Player => {
            request.player.health = (request.player.health - damage).max(0);
            if request.branch == GameBranch::Classic && request.player.health > 0 {
                currency += CLASSIC_BLOOD_PER_SAFE_SHOT;
            }
        }
        Participant::Dealer => {
            request.dealer.health = (request.dealer.health - damage).max(0);
            currency += if request.shooter == Participant::Player {
                if was_double {
                    40
                } else {
                    25
                }
            } else if request.branch == GameBranch::Classic {
                25
            } else {
                0
            };
        }
    }

    Ok(ShotResult {
        chambers: request.chambers,
        player: request.player,
        dealer: request.dealer,
        chamber_was_live: true,
        effective_target,
        damage,
        double_damage_active: next_double_damage,
        blood_currency: currency,
        retaliation_active: false,
        retains_turn: false,
        player_halve_next_hit: request.player_halve_next_hit
            && effective_target != Participant::Player,
        dealer_halve_next_hit: request.dealer_halve_next_hit
            && effective_target != Participant::Dealer,
        cylinder_empty,
    })
}

/// Applies an inventory item and removes it from the user's inventory. Timing,
/// sounds, haptics and message copy are intentionally kept in TypeScript.
pub fn resolve_item(mut request: ItemRequest) -> Result<ItemResult, GameError> {
    validate_cylinder(&request.chambers, request.current_chamber_index)?;
    let inventory = match request.user {
        Participant::Player => &mut request.player.items,
        Participant::Dealer => &mut request.dealer.items,
    };
    if request.item_index >= inventory.len() {
        return Err(GameError::MissingItem);
    }
    let item = inventory.remove(request.item_index);
    if request.branch == GameBranch::Classic && item == ItemType::Scalpel {
        return Err(GameError::ClassicScalpel);
    }
    if item == ItemType::Pliers && request.chambers[request.current_chamber_index].is_spent {
        return Err(GameError::CurrentChamberSpent);
    }

    let mut known_shell = None;
    match item {
        ItemType::Mirror => {
            let current = request.chambers[request.current_chamber_index].clone();
            if request.branch == GameBranch::Classic {
                let upcoming_blank = (1..CYLINDER_SIZE)
                    .map(|offset| (request.current_chamber_index + offset) % CYLINDER_SIZE)
                    .find(|&index| {
                        let chamber = &request.chambers[index];
                        !chamber.is_spent && !chamber.is_live
                    });
                if let Some(index) = upcoming_blank {
                    request.chambers[index].is_live = true;
                } else if !current.is_spent && !current.is_live {
                    request.chambers[request.current_chamber_index].is_live = true;
                    if request.user == Participant::Dealer {
                        known_shell = Some(true);
                    }
                }
            }
            if request.user == Participant::Dealer && known_shell.is_none() {
                known_shell = Some(current.is_live);
            }
        }
        ItemType::Pliers => {
            let chamber = &mut request.chambers[request.current_chamber_index];
            chamber.is_spent = true;
            chamber.is_ejected = Some(true);
            request.current_chamber_index = (request.current_chamber_index + 1) % CYLINDER_SIZE;
            let player = player_mut(request.user, &mut request.player, &mut request.dealer);
            player.health = (player.health - PLIERS_HEALTH_COST).max(1);
        }
        ItemType::Whiskey => {
            let player = player_mut(request.user, &mut request.player, &mut request.dealer);
            player.health = (player.health + WHISKEY_HEAL).min(player.max_health);
        }
        ItemType::Tourniquet => match request.user {
            Participant::Player => request.player_halve_next_hit = true,
            Participant::Dealer => request.dealer_halve_next_hit = true,
        },
        // Swaps health *percentages*: each side ends on the other's fraction of its own maximum.
        ItemType::Pentagram => {
            let player_health = scale_health(
                request.dealer.health,
                request.dealer.max_health,
                request.player.max_health,
            );
            let dealer_health = scale_health(
                request.player.health,
                request.player.max_health,
                request.dealer.max_health,
            );
            request.player.health = player_health;
            request.dealer.health = dealer_health;
        }
        ItemType::Cigarette => match request.user {
            Participant::Player => {
                request.player_damage_reduction_end = Some(request.now_ms + CIGARETTE_DURATION_MS)
            }
            Participant::Dealer => {
                request.dealer_damage_reduction_end = Some(request.now_ms + CIGARETTE_DURATION_MS)
            }
        },
        ItemType::Scalpel => request.double_damage_active = Some(request.user),
        ItemType::Defibrillator => {
            let player = player_mut(request.user, &mut request.player, &mut request.dealer);
            player.max_health = (player.max_health - DEFIBRILLATOR_MAX_HEALTH_BURN).max(10);
            player.health = (player.health + DEFIBRILLATOR_HEAL).min(player.max_health);
        }
        ItemType::Syringe => {
            let player = player_mut(request.user, &mut request.player, &mut request.dealer);
            player.health = (player.health + SYRINGE_HEAL).min(player.max_health);
        }
        ItemType::Razorblade => {
            let player = player_mut(request.user, &mut request.player, &mut request.dealer);
            player.health = (player.health - RAZORBLADE_HEALTH_COST).max(1);
            let chamber = &mut request.chambers[request.current_chamber_index];
            if chamber.is_live {
                request.double_damage_active = Some(request.user);
            } else {
                chamber.is_live = true;
            }
            if request.user == Participant::Dealer {
                known_shell = Some(true);
            }
        }
        ItemType::Medkit => {
            let player = player_mut(request.user, &mut request.player, &mut request.dealer);
            player.health = player.max_health;
        }
    }

    let cylinder_empty = all_spent(&request.chambers);
    Ok(ItemResult {
        chambers: request.chambers,
        current_chamber_index: request.current_chamber_index,
        player: request.player,
        dealer: request.dealer,
        double_damage_active: request.double_damage_active,
        player_damage_reduction_end: request.player_damage_reduction_end,
        dealer_damage_reduction_end: request.dealer_damage_reduction_end,
        dealer_known_shell: known_shell,
        player_halve_next_hit: request.player_halve_next_hit,
        dealer_halve_next_hit: request.dealer_halve_next_hit,
        cylinder_empty,
        item,
    })
}

/// Damage that gets through a lit cigarette (the absorbed share rounds down).
pub fn cigarette_reduced(damage: i32) -> i32 {
    damage - damage * CIGARETTE_REDUCTION_PERCENT / 100
}

/// Re-expresses `health` (out of `from_max`) as the same fraction of `to_max`, never below 1.
fn scale_health(health: i32, from_max: i32, to_max: i32) -> i32 {
    let from_max = i64::from(from_max.max(1));
    let scaled = (i64::from(health) * i64::from(to_max) + from_max / 2) / from_max;
    (scaled as i32).clamp(1, to_max.max(1))
}

fn validate_cylinder(chambers: &[Chamber], current_chamber_index: usize) -> Result<(), GameError> {
    if chambers.len() != CYLINDER_SIZE {
        return Err(GameError::InvalidCylinderSize);
    }
    if current_chamber_index >= chambers.len() {
        return Err(GameError::InvalidChamberIndex);
    }
    Ok(())
}

fn player_mut<'a>(
    participant: Participant,
    player: &'a mut PlayerState,
    dealer: &'a mut PlayerState,
) -> &'a mut PlayerState {
    match participant {
        Participant::Player => player,
        Participant::Dealer => dealer,
    }
}

fn blank_chamber() -> Chamber {
    Chamber {
        is_live: false,
        is_spent: false,
        is_ejected: None,
    }
}

fn base_shot_damage(
    branch: GameBranch,
    difficulty: Difficulty,
    shooter: Participant,
    target: Participant,
) -> i32 {
    match branch {
        // Classic is a self-shot duel: both seats take the same difficulty-scaled hit.
        GameBranch::Classic => match difficulty {
            Difficulty::Normal => 25,
            Difficulty::Hard => 20,
            Difficulty::VeryHard => 15,
            Difficulty::Nightmare => 12,
        },
        GameBranch::Revamped if shooter == target => BASE_DAMAGE * 2,
        GameBranch::Revamped => BASE_DAMAGE,
    }
}

#[derive(Debug, Clone, Copy)]
struct XorShift32 {
    state: u32,
}

impl XorShift32 {
    fn new(seed: u32) -> Self {
        // Xorshift32 has an all-zero absorbing state.
        Self {
            state: if seed == 0 { 0x6d2b_79f5 } else { seed },
        }
    }

    fn next(&mut self) -> u32 {
        self.state ^= self.state << 13;
        self.state ^= self.state >> 17;
        self.state ^= self.state << 5;
        self.state
    }

    /// Uniform float in `[0, 1)`.
    fn next_unit(&mut self) -> f64 {
        f64::from(self.next()) / 4_294_967_296.0
    }

    fn range(&mut self, start: usize, end_exclusive: usize) -> usize {
        debug_assert!(start < end_exclusive);
        start + (self.next() as usize % (end_exclusive - start))
    }

    fn range_inclusive(&mut self, start: usize, end_inclusive: usize) -> usize {
        self.range(start, end_inclusive + 1)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn player(health: i32) -> PlayerState {
        PlayerState {
            health,
            max_health: health,
            items: vec![],
        }
    }

    fn cylinder(current_live: bool) -> Vec<Chamber> {
        let mut chambers = vec![blank_chamber(); CYLINDER_SIZE];
        chambers[0].is_live = current_live;
        chambers
    }

    fn shot(branch: GameBranch, shooter: Participant, target: Participant, live: bool) -> ShotRequest {
        ShotRequest {
            branch,
            difficulty: Difficulty::Normal,
            chambers: cylinder(live),
            current_chamber_index: 0,
            player: player(100),
            dealer: player(100),
            shooter,
            target,
            double_damage_active: None,
            player_damage_reduction_active: false,
            dealer_damage_reduction_active: false,
            player_halve_next_hit: false,
            dealer_halve_next_hit: false,
            blood_currency: 0,
        }
    }

    /// Uses `item` as `user` on a 100/100 vs 100/100 table with a blank current chamber.
    fn item_request(item: ItemType, user: Participant) -> ItemRequest {
        let mut player_state = player(100);
        let mut dealer_state = player(100);
        match user {
            Participant::Player => player_state.items.push(item),
            Participant::Dealer => dealer_state.items.push(item),
        }
        ItemRequest {
            branch: GameBranch::Revamped,
            chambers: cylinder(false),
            current_chamber_index: 0,
            player: player_state,
            dealer: dealer_state,
            user,
            item_index: 0,
            double_damage_active: None,
            player_damage_reduction_end: None,
            dealer_damage_reduction_end: None,
            player_halve_next_hit: false,
            dealer_halve_next_hit: false,
            now_ms: 1_000,
        }
    }

    fn user_state<'a>(result: &'a ItemResult, user: Participant) -> &'a PlayerState {
        match user {
            Participant::Player => &result.player,
            Participant::Dealer => &result.dealer,
        }
    }

    #[test]
    fn seeded_rounds_are_reproducible_and_valid() {
        let request = RoundRequest {
            difficulty: Difficulty::Hard,
            branch: GameBranch::Revamped,
            seed: 123_456,
        };
        let first = create_round(request.clone()).unwrap();
        let second = create_round(request).unwrap();
        assert_eq!(first, second);
        assert!((1..=4).contains(&first.live_count));
        assert_eq!(
            first.chambers.iter().filter(|shell| shell.is_live).count(),
            first.live_count
        );
    }

    #[test]
    fn live_player_shot_is_resolved_by_core_and_awards_currency() {
        let result = resolve_shot(shot(
            GameBranch::Revamped,
            Participant::Player,
            Participant::Dealer,
            true,
        ))
        .unwrap();
        assert!(result.chambers[0].is_spent);
        assert_eq!(result.dealer.health, 65);
        assert_eq!(result.damage, 35);
        assert_eq!(result.blood_currency, 25);
        assert!(!result.cylinder_empty);
    }

    #[test]
    fn blank_self_shot_keeps_the_turn_in_revamped_mode() {
        let mut request = shot(
            GameBranch::Revamped,
            Participant::Player,
            Participant::Player,
            false,
        );
        request.double_damage_active = Some(Participant::Player);
        let result = resolve_shot(request).unwrap();
        assert!(!result.chamber_was_live);
        assert!(result.retains_turn);
        assert_eq!(result.double_damage_active, None);
        assert_eq!(result.blood_currency, 5);
    }

    #[test]
    fn blank_at_dealer_arms_retaliation_and_passes_turn() {
        let result = resolve_shot(shot(
            GameBranch::Revamped,
            Participant::Player,
            Participant::Dealer,
            false,
        ))
        .unwrap();
        assert!(result.retaliation_active);
        assert!(!result.retains_turn);
        assert_eq!(result.blood_currency, 0);
    }

    #[test]
    fn classic_rules_redirect_to_the_shooter_and_pay_currency() {
        let mut request = shot(
            GameBranch::Classic,
            Participant::Player,
            Participant::Dealer,
            true,
        );
        request.difficulty = Difficulty::Hard;
        let result = resolve_shot(request).unwrap();
        assert_eq!(result.effective_target, Participant::Player);
        assert_eq!(result.damage, 20);
        assert_eq!(result.player.health, 80);
        assert_eq!(result.blood_currency, 5);
        let blank = resolve_shot(shot(
            GameBranch::Classic,
            Participant::Player,
            Participant::Dealer,
            false,
        ))
        .unwrap();
        assert_eq!(blank.blood_currency, 5);
        assert!(!blank.retains_turn);

        // Both seats take the same self-shot damage in Classic.
        let mut dealer_shot = shot(
            GameBranch::Classic,
            Participant::Dealer,
            Participant::Player,
            true,
        );
        dealer_shot.difficulty = Difficulty::Hard;
        let dealer_result = resolve_shot(dealer_shot).unwrap();
        assert_eq!(dealer_result.effective_target, Participant::Dealer);
        assert_eq!(dealer_result.damage, 20);
        assert_eq!(dealer_result.dealer.health, 80);
    }

    #[test]
    fn double_damage_is_consumed_even_by_a_blank() {
        let mut request = shot(
            GameBranch::Revamped,
            Participant::Player,
            Participant::Dealer,
            true,
        );
        request.double_damage_active = Some(Participant::Player);
        let result = resolve_shot(request).unwrap();
        assert_eq!(result.damage, 70);
        assert_eq!(result.blood_currency, 40);
        assert_eq!(result.double_damage_active, None);
    }

    #[test]
    fn last_shot_reports_an_empty_cylinder() {
        let mut request = shot(
            GameBranch::Revamped,
            Participant::Player,
            Participant::Dealer,
            false,
        );
        for chamber in request.chambers.iter_mut().skip(1) {
            chamber.is_spent = true;
        }
        assert!(resolve_shot(request).unwrap().cylinder_empty);
    }

    #[test]
    fn spent_chamber_cannot_be_fired() {
        let mut request = shot(
            GameBranch::Revamped,
            Participant::Player,
            Participant::Dealer,
            true,
        );
        request.chambers[0].is_spent = true;
        assert_eq!(resolve_shot(request), Err(GameError::CurrentChamberSpent));
    }

    #[test]
    fn nightmare_dealer_cannot_one_shot_a_healthy_player() {
        let mut request = shot(
            GameBranch::Revamped,
            Participant::Dealer,
            Participant::Player,
            true,
        );
        request.difficulty = Difficulty::Nightmare;
        request.double_damage_active = Some(Participant::Dealer);
        request.player = player(60);
        let result = resolve_shot(request.clone()).unwrap();
        assert_eq!(result.damage, 55);
        assert_eq!(result.player.health, 5);

        // At or below one base hit the rule no longer applies.
        request.player = player(35);
        assert_eq!(resolve_shot(request.clone()).unwrap().player.health, 0);

        // Other difficulties, the Classic branch and the player as shooter are unaffected.
        request.player = player(60);
        request.difficulty = Difficulty::Hard;
        assert_eq!(resolve_shot(request.clone()).unwrap().player.health, 0);
        request.difficulty = Difficulty::Nightmare;
        request.shooter = Participant::Player;
        request.target = Participant::Player;
        request.double_damage_active = Some(Participant::Player);
        assert_eq!(resolve_shot(request).unwrap().player.health, 0);
    }

    #[test]
    fn tourniquet_halves_only_the_next_live_hit_on_its_owner() {
        let mut request = shot(
            GameBranch::Revamped,
            Participant::Player,
            Participant::Dealer,
            true,
        );
        request.dealer_halve_next_hit = true;
        let result = resolve_shot(request).unwrap();
        assert_eq!(result.damage, 18);
        assert_eq!(result.dealer.health, 82);
        assert!(!result.dealer_halve_next_hit);

        // A hit on someone else leaves the flag pending.
        let mut request = shot(
            GameBranch::Revamped,
            Participant::Dealer,
            Participant::Player,
            true,
        );
        request.dealer_halve_next_hit = true;
        let result = resolve_shot(request).unwrap();
        assert_eq!(result.damage, 35);
        assert!(result.dealer_halve_next_hit);

        // Blank rounds never consume it.
        let mut request = shot(
            GameBranch::Revamped,
            Participant::Player,
            Participant::Dealer,
            false,
        );
        request.dealer_halve_next_hit = true;
        request.player_halve_next_hit = true;
        let result = resolve_shot(request).unwrap();
        assert!(result.dealer_halve_next_hit && result.player_halve_next_hit);
    }

    #[test]
    fn tourniquet_stacks_with_double_damage_and_cigarette() {
        let mut request = shot(
            GameBranch::Revamped,
            Participant::Player,
            Participant::Dealer,
            true,
        );
        request.double_damage_active = Some(Participant::Player);
        request.dealer_halve_next_hit = true;
        assert_eq!(resolve_shot(request.clone()).unwrap().damage, 35);
        request.dealer_damage_reduction_active = true;
        // 35 absorbs 40% (14), leaving 21.
        assert_eq!(resolve_shot(request).unwrap().damage, 21);
    }

    #[test]
    fn cigarette_absorbs_a_share_of_every_hit_not_a_flat_amount() {
        assert_eq!(cigarette_reduced(70), 42);
        assert_eq!(cigarette_reduced(35), 21);
        assert_eq!(cigarette_reduced(25), 15);
        assert_eq!(cigarette_reduced(12), 8);
        assert_eq!(cigarette_reduced(0), 0);
        let mut request = shot(GameBranch::Classic, Participant::Player, Participant::Player, true);
        request.player_damage_reduction_active = true;
        let result = resolve_shot(request).unwrap();
        assert_eq!(result.damage, 15);
        assert_eq!(result.player.health, 85);
    }

    #[test]
    fn tourniquet_item_arms_the_flag_for_its_user_only() {
        let result = resolve_item(item_request(ItemType::Tourniquet, Participant::Player)).unwrap();
        assert!(result.player_halve_next_hit);
        assert!(!result.dealer_halve_next_hit);
        assert_eq!(result.player.max_health, 100);
        let result = resolve_item(item_request(ItemType::Tourniquet, Participant::Dealer)).unwrap();
        assert!(result.dealer_halve_next_hit);
        assert!(!result.player_halve_next_hit);
        assert!(result.dealer.items.is_empty());
    }

    #[test]
    fn pliers_ejects_shell_advances_cylinder_and_cannot_kill_user() {
        let mut request = item_request(ItemType::Pliers, Participant::Player);
        request.chambers = cylinder(true);
        request.player.health = 5;
        let result = resolve_item(request).unwrap();
        assert!(result.chambers[0].is_spent);
        assert_eq!(result.chambers[0].is_ejected, Some(true));
        assert_eq!(result.current_chamber_index, 1);
        assert_eq!(result.player.health, 1);
        assert!(!result.cylinder_empty);
    }

    #[test]
    fn pliers_on_the_last_shell_reports_an_empty_cylinder() {
        let mut request = item_request(ItemType::Pliers, Participant::Dealer);
        for chamber in request.chambers.iter_mut().skip(1) {
            chamber.is_spent = true;
        }
        let result = resolve_item(request).unwrap();
        assert!(result.cylinder_empty);
        assert_eq!(result.dealer.health, 95);
    }

    #[test]
    fn razorblade_turns_a_blank_live_without_killing_the_user() {
        let mut request = item_request(ItemType::Razorblade, Participant::Player);
        request.player.health = 10;
        let result = resolve_item(request).unwrap();
        assert_eq!(result.player.health, 1);
        assert!(result.chambers[0].is_live);
        assert_eq!(result.double_damage_active, None);
        assert_eq!(result.dealer_known_shell, None);
    }

    #[test]
    fn razorblade_doubles_an_already_live_shell_and_informs_the_dealer() {
        let mut request = item_request(ItemType::Razorblade, Participant::Dealer);
        request.chambers = cylinder(true);
        let result = resolve_item(request).unwrap();
        assert_eq!(result.dealer.health, 90);
        assert_eq!(result.double_damage_active, Some(Participant::Dealer));
        assert_eq!(result.dealer_known_shell, Some(true));
    }

    #[test]
    fn classic_mirror_curses_the_next_available_blank() {
        let mut request = item_request(ItemType::Mirror, Participant::Player);
        request.branch = GameBranch::Classic;
        request.chambers = cylinder(true);
        request.chambers[1].is_live = false;
        let result = resolve_item(request).unwrap();
        assert!(result.chambers[1].is_live);
    }

    #[test]
    fn classic_mirror_falls_back_to_the_current_blank_then_to_nothing() {
        let mut request = item_request(ItemType::Mirror, Participant::Dealer);
        request.branch = GameBranch::Classic;
        for chamber in request.chambers.iter_mut().skip(1) {
            chamber.is_spent = true;
        }
        let result = resolve_item(request).unwrap();
        assert!(result.chambers[0].is_live);
        assert_eq!(result.dealer_known_shell, Some(true));

        let mut request = item_request(ItemType::Mirror, Participant::Dealer);
        request.branch = GameBranch::Classic;
        request.chambers = vec![
            Chamber {
                is_live: true,
                is_spent: false,
                is_ejected: None
            };
            CYLINDER_SIZE
        ];
        let result = resolve_item(request).unwrap();
        assert_eq!(result.dealer_known_shell, Some(true));
    }

    #[test]
    fn revamped_mirror_only_reveals_the_shell_to_the_dealer() {
        let result = resolve_item(item_request(ItemType::Mirror, Participant::Dealer)).unwrap();
        assert_eq!(result.dealer_known_shell, Some(false));
        assert!(!result.chambers[0].is_live);
        let result = resolve_item(item_request(ItemType::Mirror, Participant::Player)).unwrap();
        assert_eq!(result.dealer_known_shell, None);
    }

    #[test]
    fn healing_items_respect_the_health_cap() {
        let heal = |item: ItemType, health: i32, max_health: i32| {
            let mut request = item_request(item, Participant::Player);
            request.player.health = health;
            request.player.max_health = max_health;
            let result = resolve_item(request).unwrap();
            (result.player.health, result.player.max_health)
        };
        assert_eq!(heal(ItemType::Whiskey, 30, 100), (50, 100));
        assert_eq!(heal(ItemType::Whiskey, 90, 100), (100, 100));
        assert_eq!(heal(ItemType::Syringe, 30, 100), (80, 100));
        assert_eq!(heal(ItemType::Syringe, 70, 100), (100, 100));
        assert_eq!(heal(ItemType::Medkit, 1, 100), (100, 100));
        assert_eq!(heal(ItemType::Defibrillator, 30, 100), (70, 90));
        assert_eq!(heal(ItemType::Defibrillator, 95, 100), (90, 90));
        assert_eq!(heal(ItemType::Defibrillator, 5, 15), (10, 10));
    }

    #[test]
    fn pentagram_swaps_health_and_keeps_maximums() {
        let mut request = item_request(ItemType::Pentagram, Participant::Dealer);
        request.player.health = 80;
        request.dealer.health = 20;
        let result = resolve_item(request).unwrap();
        assert_eq!(result.player.health, 20);
        assert_eq!(result.dealer.health, 80);
        assert_eq!(result.dealer.max_health, 100);
    }

    #[test]
    fn pentagram_swaps_percentages_so_nobody_exceeds_their_maximum() {
        // A 50 HP player at full health against a 150 HP dealer on 30: each takes the other's fraction.
        let mut request = item_request(ItemType::Pentagram, Participant::Player);
        request.player = PlayerState {
            health: 50,
            max_health: 50,
            items: vec![ItemType::Pentagram],
        };
        request.dealer = PlayerState {
            health: 30,
            max_health: 150,
            items: vec![],
        };
        let result = resolve_item(request).unwrap();
        assert_eq!((result.player.health, result.player.max_health), (10, 50));
        assert_eq!((result.dealer.health, result.dealer.max_health), (150, 150));
        // Never rounds a living participant down to zero.
        assert_eq!(scale_health(1, 150, 50), 1);
        assert_eq!(scale_health(150, 150, 50), 50);
    }

    #[test]
    fn cigarette_sets_a_twenty_second_window_for_its_user() {
        let result = resolve_item(item_request(ItemType::Cigarette, Participant::Dealer)).unwrap();
        assert_eq!(result.dealer_damage_reduction_end, Some(21_000));
        assert_eq!(result.player_damage_reduction_end, None);
    }

    #[test]
    fn scalpel_arms_double_damage_and_is_banned_in_classic() {
        let result = resolve_item(item_request(ItemType::Scalpel, Participant::Player)).unwrap();
        assert_eq!(result.double_damage_active, Some(Participant::Player));
        let mut request = item_request(ItemType::Scalpel, Participant::Player);
        request.branch = GameBranch::Classic;
        assert_eq!(resolve_item(request), Err(GameError::ClassicScalpel));
    }

    #[test]
    fn every_item_is_consumed_from_the_users_inventory() {
        for item in [
            ItemType::Mirror,
            ItemType::Pliers,
            ItemType::Whiskey,
            ItemType::Tourniquet,
            ItemType::Pentagram,
            ItemType::Cigarette,
            ItemType::Scalpel,
            ItemType::Defibrillator,
            ItemType::Syringe,
            ItemType::Razorblade,
            ItemType::Medkit,
        ] {
            let result = resolve_item(item_request(item, Participant::Player)).unwrap();
            assert_eq!(result.item, item);
            assert!(user_state(&result, Participant::Player).items.is_empty());
        }
        let mut request = item_request(ItemType::Whiskey, Participant::Player);
        request.item_index = 3;
        assert_eq!(resolve_item(request), Err(GameError::MissingItem));
    }

    fn drops(seed: u32, count: usize, recipient: Participant, difficulty: Difficulty, branch: GameBranch) -> DropResult {
        roll_item_drops(DropRequest {
            difficulty,
            branch,
            recipient,
            count,
            seed,
        })
        .unwrap()
    }

    #[test]
    fn item_drops_are_deterministic_and_advance_the_seed() {
        let a = drops(42, 5, Participant::Player, Difficulty::Hard, GameBranch::Revamped);
        let b = drops(42, 5, Participant::Player, Difficulty::Hard, GameBranch::Revamped);
        assert_eq!(a, b);
        assert_eq!(a.items.len(), 5);
        assert_ne!(a.next_seed, 42);
        let c = drops(a.next_seed, 5, Participant::Player, Difficulty::Hard, GameBranch::Revamped);
        assert_ne!(a.items, c.items);
        // Splitting a roll along the seed chain equals one long roll.
        let first = drops(42, 2, Participant::Dealer, Difficulty::Nightmare, GameBranch::Revamped);
        let rest = drops(first.next_seed, 3, Participant::Dealer, Difficulty::Nightmare, GameBranch::Revamped);
        let whole = drops(42, 5, Participant::Dealer, Difficulty::Nightmare, GameBranch::Revamped);
        let mut joined = first.items.clone();
        joined.extend(rest.items.iter().copied());
        assert_eq!(joined, whole.items);
        assert_eq!(rest.next_seed, whole.next_seed);
    }

    #[test]
    fn classic_drops_never_contain_the_scalpel() {
        for seed in 1..200 {
            let result = drops(seed, 16, Participant::Dealer, Difficulty::Hard, GameBranch::Classic);
            assert!(!result.items.contains(&ItemType::Scalpel));
        }
        let mut saw_scalpel = false;
        for seed in 1..200 {
            saw_scalpel |= drops(seed, 16, Participant::Player, Difficulty::Normal, GameBranch::Revamped)
                .items
                .contains(&ItemType::Scalpel);
        }
        assert!(saw_scalpel);
    }

    #[test]
    fn drop_rarity_distribution_follows_the_weights() {
        let mut exotic = 0;
        let mut total = 0;
        let mut seed = 7;
        for _ in 0..2_000 {
            let result = drops(seed, 16, Participant::Dealer, Difficulty::Nightmare, GameBranch::Revamped);
            seed = result.next_seed;
            for item in result.items {
                total += 1;
                if matches!(item, ItemType::Syringe | ItemType::Razorblade | ItemType::Medkit) {
                    exotic += 1;
                }
            }
        }
        let share = f64::from(exotic) / f64::from(total);
        assert!((0.08..0.12).contains(&share), "exotic share was {share}");
    }

    #[test]
    fn oversized_rolls_are_rejected() {
        assert_eq!(
            roll_item_drops(DropRequest {
                difficulty: Difficulty::Normal,
                branch: GameBranch::Classic,
                recipient: Participant::Player,
                count: 1_000,
                seed: 1,
            }),
            Err(GameError::InvalidCount)
        );
        assert_eq!(
            roll_floats(FloatRequest { count: 1_000, seed: 1 }),
            Err(GameError::InvalidCount)
        );
    }

    #[test]
    fn floats_are_unit_interval_and_reproducible() {
        let a = roll_floats(FloatRequest { count: 8, seed: 9 }).unwrap();
        let b = roll_floats(FloatRequest { count: 8, seed: 9 }).unwrap();
        assert_eq!(a, b);
        assert!(a.values.iter().all(|value| (0.0..1.0).contains(value)));
    }

    #[test]
    fn seed_zero_is_remapped_instead_of_sticking() {
        let result = roll_floats(FloatRequest { count: 2, seed: 0 }).unwrap();
        assert_ne!(result.next_seed, 0);
        assert_ne!(result.values[0], result.values[1]);
    }
}
