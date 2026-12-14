export type MapId =
  | 'forest_night'
  | 'hospital'
  | 'school'
  | 'factory'
  | 'mansion';

export type GameMode = 'casual' | 'ranked';

export type UserRole = 'owner' | 'player';

export type RankTier =
  | 'Initiate'
  | 'Watcher'
  | 'Tracker'
  | 'Survivor'
  | 'Warden'
  | 'Apex';

export type CameraMode = 'fpp' | 'tpp';
export type GraphicsQuality = 'low' | 'medium' | 'high';

export interface ControlLayoutSettings {
  joystickSize: number; // 0.8 - 1.4
  buttonScale: number; // 0.8 - 1.4
  hudOpacity: number; // 0.5 - 1.0
  swapJoysticks: boolean;
}

export interface PlayerSettings {
  lookSensitivity: number; // 0.3 - 2.5
  cameraMode: CameraMode;
  resolutionScale: number; // 0.6 - 1.0
  graphicsQuality: GraphicsQuality;
  masterVolume: number; // 0 - 1
  musicVolume: number; // 0 - 1
  effectsVolume: number; // 0 - 1
  voiceVolume: number; // 0 - 1
  micEnabledByDefault: boolean;
  hideStatusBarsInMatch: boolean;
  controlLayout: ControlLayoutSettings;
}

export interface PublicProfile {
  id: string;
  username: string;
  role: UserRole;
  lwCoins: number;
  xp: number;
  rankTier: RankTier;
  rankPoints: number;
  selectedSkin: string;
  selectedWeaponUpgrade: string;
  matchesPlayed: number;
  matchesWon: number;
  objectivesCompleted: number;
  eliminations: number;
  settings: PlayerSettings;
}

export interface StoreItem {
  id: string;
  name: string;
  description: string;
  category: 'skin' | 'upgrade' | 'consumable' | 'exchange';
  priceCoins: number;
  coinGrant?: number;
  xpCost?: number;
  accentHex?: string;
  statNote?: string;
}

export interface InventoryEntry {
  itemId: string;
  itemType: 'skin' | 'upgrade' | 'consumable';
  quantity: number;
  acquiredAt: string;
}

export interface TransactionRecord {
  id: string;
  type: string;
  amount: number;
  balanceAfter: number;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface MatchHistoryRecord {
  id: string;
  mapId: MapId;
  mode: GameMode;
  winner: 'survivors' | 'hunter' | 'timeout';
  durationSec: number;
  coinsEarned: number;
  xpEarned: number;
  rankDelta: number;
  survived: boolean;
  createdAt: string;
}

export type ObjectiveKind =
  | 'find_object'
  | 'restore_power'
  | 'activate_equipment'
  | 'unlock_area'
  | 'collect_item';

export interface MapCollider {
  id: string;
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  kind: 'wall' | 'prop' | 'door' | 'building' | 'pillar';
  lockedByObjectiveId?: string;
}

export interface MapObjectiveDef {
  id: string;
  title: string;
  description: string;
  kind: ObjectiveKind;
  x: number;
  y: number;
  z: number;
  requiresObjectiveId?: string;
  holdSeconds: number;
}

export interface MapCreatureDef {
  id: string;
  species: 'mutant_wolf' | 'factory_rat' | 'bat' | 'ward_crawler';
  x: number;
  y: number;
  z: number;
  patrolRadius: number;
}

export interface MapDefinition {
  id: MapId;
  name: string;
  subtitle: string;
  description: string;
  environmentTag: string;
  durationSec: number;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  fogColor: number;
  fogDensity: number;
  ambientSky: number;
  ambientGround: number;
  hasRain: boolean;
  colliders: MapCollider[];
  objectives: MapObjectiveDef[];
  extractionPoint: { x: number; y: number; z: number; radius: number };
  survivorSpawns: Array<{ x: number; y: number; z: number }>;
  hunterSpawn: { x: number; y: number; z: number };
  patrolWaypoints: Array<{ x: number; z: number }>;
  creatures: MapCreatureDef[];
}

export type HunterBehaviorState =
  | 'PATROL'
  | 'EXPLORE'
  | 'INVESTIGATE_SOUND'
  | 'SEARCH'
  | 'CHASE'
  | 'ATTACK'
  | 'STUNNED'
  | 'RECOVERING';

export interface MatchPlayerState {
  userId: string;
  username: string;
  skinId: string;
  weaponUpgradeId: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  health: number;
  maxHealth: number;
  stamina: number;
  flashlightOn: boolean;
  flashlightBattery: number;
  crouching: boolean;
  sprinting: boolean;
  eliminated: boolean;
  spectatingTargetId: string | null;
  connected: boolean;
  flashbangCooldownUntil: number;
  stunCooldownUntil: number;
  flashbangCharges: number;
  stunAmmo: number;
  antiHunterUnlocked: boolean;
  antiHunterActiveUntil: number;
  antiHunterCooldownUntil: number;
  antiHunterUsedCount: number;
  objectivesDone: number;
}

export interface MatchObjectiveState {
  id: string;
  title: string;
  kind: ObjectiveKind;
  x: number;
  y: number;
  z: number;
  completed: boolean;
  progress: number; // 0..1
  requiresObjectiveId?: string;
}

export interface HunterState {
  x: number;
  y: number;
  z: number;
  yaw: number;
  state: HunterBehaviorState;
  targetUserId: string | null;
  stunnedUntil: number;
  banishedUntil: number;
  lastAlertPos: { x: number; z: number } | null;
}

export interface CreatureState {
  id: string;
  species: 'mutant_wolf' | 'factory_rat' | 'bat' | 'ward_crawler';
  x: number;
  y: number;
  z: number;
  yaw: number;
  alerted: boolean;
}

export interface MatchStateSnapshot {
  matchId: string;
  mapId: MapId;
  mode: GameMode;
  status: 'loading' | 'active' | 'ended';
  startedAt: number;
  remainingSec: number;
  powerRestored: boolean;
  extractionUnlocked: boolean;
  antiHunterUnlockedAtTaskCount: number;
  players: MatchPlayerState[];
  objectives: MatchObjectiveState[];
  hunter: HunterState;
  creatures: CreatureState[];
  winner: 'survivors' | 'hunter' | 'timeout' | null;
  lastEventText: string | null;
}

export interface TeamMember {
  userId: string;
  username: string;
  skinId: string;
  ready: boolean;
  isLeader: boolean;
  voiceMuted: boolean;
  speaking: boolean;
}

export interface TeamState {
  teamId: string;
  code: string;
  leaderId: string;
  mapId: MapId;
  mode: GameMode;
  members: TeamMember[];
  inQueue: boolean;
  queueStartedAt: number | null;
}

export interface ChatMessage {
  id: string;
  channel: 'team' | 'match';
  senderId: string;
  senderName: string;
  text: string;
  timestamp: number;
}

export interface SecurityAuditCheckResult {
  testName: string;
  expectedBehavior: string;
  actualResult: string;
  evidence: string;
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'INFORMATIONAL';
  affectedComponent: string;
  recommendedCorrection: string;
  retestResult: 'PASS' | 'FAIL';
}
