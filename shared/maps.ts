import type { MapCollider, MapDefinition, MapId } from './types.ts';

export const MAPS: Record<MapId, MapDefinition> = {
  forest_night: {
    id: 'forest_night',
    name: 'Forest Night',
    subtitle: 'Blackpine Ridge · Sector 01',
    description:
      'Dense pines, midnight fog, cold rain, an abandoned ranger cabin, and eyes watching between the trunks.',
    environmentTag: 'Outdoor Wilderness · Rain & Wind',
    durationSec: 420,
    bounds: { minX: -48, maxX: 48, minZ: -48, maxZ: 48 },
    fogColor: 0x0a100e,
    fogDensity: 0.036,
    ambientSky: 0x263532,
    ambientGround: 0x0d120f,
    hasRain: true,
    colliders: [
      // Abandoned Ranger Cabin (x: -18..-8, z: -18..-8) with doorway on +Z
      { id: 'cabin_w', x: -18, y: 2, z: -13, w: 0.8, h: 4, d: 10, kind: 'building' },
      { id: 'cabin_e', x: -8, y: 2, z: -13, w: 0.8, h: 4, d: 10, kind: 'building' },
      { id: 'cabin_n', x: -13, y: 2, z: -18, w: 10, h: 4, d: 0.8, kind: 'building' },
      { id: 'cabin_s_l', x: -16.2, y: 2, z: -8, w: 3.6, h: 4, d: 0.8, kind: 'building' },
      { id: 'cabin_s_r', x: -9.8, y: 2, z: -8, w: 3.6, h: 4, d: 0.8, kind: 'building' },
      // Ranger Watchtower Shed (x: 16..24, z: 10..18)
      { id: 'shed_n', x: 20, y: 1.8, z: 10, w: 8, h: 3.6, d: 0.8, kind: 'building' },
      { id: 'shed_w', x: 16, y: 1.8, z: 14, w: 0.8, h: 3.6, d: 8, kind: 'building' },
      { id: 'shed_e', x: 24, y: 1.8, z: 14, w: 0.8, h: 3.6, d: 8, kind: 'building' },
      // Ruined Stone Wall & Boulders
      { id: 'rock_1', x: 2, y: 1.4, z: -6, w: 3.5, h: 2.8, d: 3.2, kind: 'prop' },
      { id: 'rock_2', x: -24, y: 1.6, z: 14, w: 4.2, h: 3.2, d: 3.8, kind: 'prop' },
      { id: 'rock_3', x: 12, y: 1.3, z: -22, w: 3.4, h: 2.6, d: 3.4, kind: 'prop' },
      { id: 'log_1', x: -4, y: 0.7, z: 16, w: 6.5, h: 1.4, d: 1.5, kind: 'prop' },
      // Locked Extraction Gate House barrier
      {
        id: 'forest_gate',
        x: 0,
        y: 1.8,
        z: -36,
        w: 6,
        h: 3.6,
        d: 0.8,
        kind: 'door',
        lockedByObjectiveId: 'fn_unlock_gate',
      },
    ],
    objectives: [
      {
        id: 'fn_find_fuse',
        title: 'Find Cabin Fuse Box Key',
        description: 'Search the abandoned ranger cabin for the generator fuse.',
        kind: 'find_object',
        x: -13,
        y: 1,
        z: -14,
        holdSeconds: 1.5,
      },
      {
        id: 'fn_restore_power',
        title: 'Restore Forest Substation',
        description: 'Install the fuse at the east generator shed to restore power.',
        kind: 'restore_power',
        x: 20,
        y: 1,
        z: 14,
        requiresObjectiveId: 'fn_find_fuse',
        holdSeconds: 2.5,
      },
      {
        id: 'fn_activate_beacon',
        title: 'Activate Emergency Radio',
        description: 'Transmit extraction coordinates from the hill tower.',
        kind: 'activate_equipment',
        x: -22,
        y: 1,
        z: 18,
        requiresObjectiveId: 'fn_restore_power',
        holdSeconds: 2.5,
      },
      {
        id: 'fn_unlock_gate',
        title: 'Unlock North Trail Gate',
        description: 'Disengage the powered magnetic lock on the north pass.',
        kind: 'unlock_area',
        x: 3,
        y: 1,
        z: -33,
        requiresObjectiveId: 'fn_activate_beacon',
        holdSeconds: 2.0,
      },
    ],
    extractionPoint: { x: 0, y: 0, z: -41, radius: 4.5 },
    survivorSpawns: [
      { x: 0, y: 0, z: 28 },
      { x: -4, y: 0, z: 29 },
      { x: 4, y: 0, z: 29 },
      { x: -7, y: 0, z: 26 },
      { x: 7, y: 0, z: 26 },
      { x: 0, y: 0, z: 32 },
    ],
    hunterSpawn: { x: 16, y: 0, z: -26 },
    patrolWaypoints: [
      { x: 0, z: 0 },
      { x: -15, z: -2 },
      { x: 14, z: 4 },
      { x: 16, z: -22 },
      { x: -20, z: 14 },
      { x: 0, z: -26 },
      { x: 6, z: 18 },
    ],
    creatures: [
      { id: 'wolf_1', species: 'mutant_wolf', x: -24, y: 0, z: -4, patrolRadius: 9 },
      { id: 'wolf_2', species: 'mutant_wolf', x: 22, y: 0, z: -12, patrolRadius: 9 },
      { id: 'bat_fn_1', species: 'bat', x: -13, y: 3.4, z: -12, patrolRadius: 6 },
    ],
  },

  hospital: {
    id: 'hospital',
    name: 'Abandoned Hospital',
    subtitle: 'St. Jude Psychiatric Wing · Floor B1',
    description:
      'Reception desk, flickering ward corridors, patient rooms, medical storage, and surgical bays.',
    environmentTag: 'Indoor Facility · Flickering Fluorescents',
    durationSec: 450,
    bounds: { minX: -34, maxX: 34, minZ: -34, maxZ: 34 },
    fogColor: 0x0b0e0f,
    fogDensity: 0.045,
    ambientSky: 0x252d30,
    ambientGround: 0x0d1012,
    hasRain: false,
    colliders: [
      // Outer hospital perimeter
      { id: 'hosp_n', x: 0, y: 2.2, z: -34, w: 68, h: 4.4, d: 1, kind: 'wall' },
      { id: 'hosp_s', x: 0, y: 2.2, z: 34, w: 68, h: 4.4, d: 1, kind: 'wall' },
      { id: 'hosp_w', x: -34, y: 2.2, z: 0, w: 1, h: 4.4, d: 68, kind: 'wall' },
      { id: 'hosp_e', x: 34, y: 2.2, z: 0, w: 1, h: 4.4, d: 68, kind: 'wall' },
      // Reception desk
      { id: 'recep_desk', x: 0, y: 0.65, z: 18, w: 9, h: 1.3, d: 2, kind: 'prop' },
      // Ward corridor dividers with doorway openings
      { id: 'ward_w_wall', x: -12, y: 2.2, z: 2, w: 1, h: 4.4, d: 22, kind: 'wall' },
      { id: 'ward_e_wall', x: 12, y: 2.2, z: 2, w: 1, h: 4.4, d: 22, kind: 'wall' },
      // Patient rooms partitions
      { id: 'pat_w1', x: -23, y: 2.2, z: -4, w: 14, h: 4.4, d: 0.8, kind: 'wall' },
      { id: 'pat_e1', x: 23, y: 2.2, z: -4, w: 14, h: 4.4, d: 0.8, kind: 'wall' },
      // Medical storage & surgical bay partitions
      { id: 'med_n_l', x: -18, y: 2.2, z: -18, w: 16, h: 4.4, d: 0.8, kind: 'wall' },
      { id: 'med_n_r', x: 18, y: 2.2, z: -18, w: 16, h: 4.4, d: 0.8, kind: 'wall' },
      // Gurneys / equipment props
      { id: 'gurney_1', x: 2.5, y: 0.6, z: 2, w: 1.2, h: 1.2, d: 2.6, kind: 'prop' },
      { id: 'gurney_2', x: -22, y: 0.6, z: 8, w: 1.2, h: 1.2, d: 2.6, kind: 'prop' },
      {
        id: 'hosp_exit_door',
        x: 0,
        y: 2,
        z: -26,
        w: 6,
        h: 4,
        d: 0.8,
        kind: 'door',
        lockedByObjectiveId: 'hp_unlock_exit',
      },
    ],
    objectives: [
      {
        id: 'hp_collect_samples',
        title: 'Collect Medical Keycard',
        description: 'Retrieve the chief surgeon access card from Patient Ward West.',
        kind: 'collect_item',
        x: -24,
        y: 1,
        z: 6,
        holdSeconds: 1.5,
      },
      {
        id: 'hp_restore_power',
        title: 'Restart Backup Generator',
        description: 'Flip the main breaker inside East Storage.',
        kind: 'restore_power',
        x: 24,
        y: 1,
        z: 6,
        holdSeconds: 2.5,
      },
      {
        id: 'hp_activate_panel',
        title: 'Activate Quarantine Override',
        description: 'Use the keycard at the Surgical Lab console.',
        kind: 'activate_equipment',
        x: -20,
        y: 1,
        z: -24,
        requiresObjectiveId: 'hp_collect_samples',
        holdSeconds: 2.5,
      },
      {
        id: 'hp_unlock_exit',
        title: 'Unlock Ambulance Bay',
        description: 'Open the powered steel shutter at the north stairwell.',
        kind: 'unlock_area',
        x: 4,
        y: 1,
        z: -24,
        requiresObjectiveId: 'hp_restore_power',
        holdSeconds: 2.0,
      },
    ],
    extractionPoint: { x: 0, y: 0, z: -30, radius: 4.0 },
    survivorSpawns: [
      { x: 0, y: 0, z: 26 },
      { x: -3, y: 0, z: 27 },
      { x: 3, y: 0, z: 27 },
      { x: -6, y: 0, z: 25 },
      { x: 6, y: 0, z: 25 },
      { x: 0, y: 0, z: 29 },
    ],
    hunterSpawn: { x: 20, y: 0, z: -24 },
    patrolWaypoints: [
      { x: 0, z: 12 },
      { x: 0, z: -6 },
      { x: -20, z: 6 },
      { x: 20, z: 6 },
      { x: -20, z: -24 },
      { x: 20, z: -24 },
    ],
    creatures: [
      { id: 'crawler_1', species: 'ward_crawler', x: -20, y: 0, z: -10, patrolRadius: 7 },
      { id: 'crawler_2', species: 'ward_crawler', x: 20, y: 0, z: -10, patrolRadius: 7 },
      { id: 'bat_hp_1', species: 'bat', x: 0, y: 3.3, z: -12, patrolRadius: 8 },
    ],
  },

  school: {
    id: 'school',
    name: 'Abandoned School',
    subtitle: 'Oakridge Academy · North Annex',
    description:
      'Silent classrooms, dusty library stacks, long locker hallways, principal office, and basement storage.',
    environmentTag: 'Indoor Campus · Moonlit Windows',
    durationSec: 450,
    bounds: { minX: -36, maxX: 36, minZ: -36, maxZ: 36 },
    fogColor: 0x0c0e11,
    fogDensity: 0.04,
    ambientSky: 0x2a3138,
    ambientGround: 0x101316,
    hasRain: false,
    colliders: [
      { id: 'sch_n', x: 0, y: 2.2, z: -36, w: 72, h: 4.4, d: 1, kind: 'wall' },
      { id: 'sch_s', x: 0, y: 2.2, z: 36, w: 72, h: 4.4, d: 1, kind: 'wall' },
      { id: 'sch_w', x: -36, y: 2.2, z: 0, w: 1, h: 4.4, d: 72, kind: 'wall' },
      { id: 'sch_e', x: 36, y: 2.2, z: 0, w: 1, h: 4.4, d: 72, kind: 'wall' },
      // Central hallway locker banks
      { id: 'hall_w', x: -10, y: 2.2, z: 4, w: 0.9, h: 4.4, d: 24, kind: 'wall' },
      { id: 'hall_e', x: 10, y: 2.2, z: 4, w: 0.9, h: 4.4, d: 24, kind: 'wall' },
      // Library stacks (West wing)
      { id: 'lib_shelf_1', x: -22, y: 1.5, z: -12, w: 8, h: 3, d: 1.2, kind: 'prop' },
      { id: 'lib_shelf_2', x: -22, y: 1.5, z: -4, w: 8, h: 3, d: 1.2, kind: 'prop' },
      // Classroom desks (East wing)
      { id: 'desk_1', x: 22, y: 0.6, z: -8, w: 3, h: 1.2, d: 2, kind: 'prop' },
      { id: 'desk_2', x: 22, y: 0.6, z: 4, w: 3, h: 1.2, d: 2, kind: 'prop' },
      // Principal office divider
      { id: 'office_wall', x: 20, y: 2.2, z: -18, w: 18, h: 4.4, d: 0.8, kind: 'wall' },
      {
        id: 'sch_gate',
        x: 0,
        y: 2,
        z: -28,
        w: 6,
        h: 4,
        d: 0.8,
        kind: 'door',
        lockedByObjectiveId: 'sc_unlock_courtyard',
      },
    ],
    objectives: [
      {
        id: 'sc_find_ledger',
        title: 'Find Master Key in Office',
        description: 'Search the principal office desk for the annex key.',
        kind: 'find_object',
        x: 24,
        y: 1,
        z: -25,
        holdSeconds: 1.5,
      },
      {
        id: 'sc_collect_books',
        title: 'Collect Archive Tape in Library',
        description: 'Recover the surveillance reel from the west library stacks.',
        kind: 'collect_item',
        x: -24,
        y: 1,
        z: -8,
        holdSeconds: 1.8,
      },
      {
        id: 'sc_restore_power',
        title: 'Restore Boiler Room Power',
        description: 'Reconnect power in the southeast storage closet.',
        kind: 'restore_power',
        x: 24,
        y: 1,
        z: 18,
        holdSeconds: 2.5,
      },
      {
        id: 'sc_unlock_courtyard',
        title: 'Unlock Courtyard Exit',
        description: 'Unlock the north courtyard double doors.',
        kind: 'unlock_area',
        x: 4,
        y: 1,
        z: -25,
        requiresObjectiveId: 'sc_find_ledger',
        holdSeconds: 2.0,
      },
    ],
    extractionPoint: { x: 0, y: 0, z: -32, radius: 4.0 },
    survivorSpawns: [
      { x: 0, y: 0, z: 27 },
      { x: -3, y: 0, z: 28 },
      { x: 3, y: 0, z: 28 },
      { x: -6, y: 0, z: 26 },
      { x: 6, y: 0, z: 26 },
      { x: 0, y: 0, z: 30 },
    ],
    hunterSpawn: { x: -24, y: 0, z: -24 },
    patrolWaypoints: [
      { x: 0, z: 10 },
      { x: 0, z: -12 },
      { x: -22, z: -16 },
      { x: -22, z: 12 },
      { x: 22, z: 12 },
      { x: 22, z: -24 },
    ],
    creatures: [
      { id: 'bat_sc_1', species: 'bat', x: 0, y: 3.5, z: 0, patrolRadius: 10 },
      { id: 'bat_sc_2', species: 'bat', x: -20, y: 3.5, z: -10, patrolRadius: 8 },
      { id: 'rat_sc_1', species: 'factory_rat', x: 18, y: 0, z: 16, patrolRadius: 6 },
    ],
  },

  factory: {
    id: 'factory',
    name: 'Factory',
    subtitle: 'Ironworks Foundry · Plant 04',
    description:
      'Heavy industrial machinery, metal corridors, steam pipes, dim amber warning lamps, and mutant rats.',
    environmentTag: 'Industrial Plant · Heavy Machinery',
    durationSec: 450,
    bounds: { minX: -38, maxX: 38, minZ: -38, maxZ: 38 },
    fogColor: 0x0d0d0c,
    fogDensity: 0.038,
    ambientSky: 0x2e2a24,
    ambientGround: 0x101010,
    hasRain: false,
    colliders: [
      { id: 'fac_n', x: 0, y: 2.5, z: -38, w: 76, h: 5, d: 1, kind: 'wall' },
      { id: 'fac_s', x: 0, y: 2.5, z: 38, w: 76, h: 5, d: 1, kind: 'wall' },
      { id: 'fac_w', x: -38, y: 2.5, z: 0, w: 1, h: 5, d: 76, kind: 'wall' },
      { id: 'fac_e', x: 38, y: 2.5, z: 0, w: 1, h: 5, d: 76, kind: 'wall' },
      // Heavy turbine / press blocks
      { id: 'mach_1', x: -14, y: 2, z: 0, w: 8, h: 4, d: 10, kind: 'prop' },
      { id: 'mach_2', x: 14, y: 2, z: 0, w: 8, h: 4, d: 10, kind: 'prop' },
      { id: 'mach_3', x: 0, y: 1.8, z: -14, w: 10, h: 3.6, d: 6, kind: 'prop' },
      // Metal storage corridors
      { id: 'corr_w', x: -24, y: 2.2, z: -18, w: 0.8, h: 4.4, d: 18, kind: 'wall' },
      { id: 'corr_e', x: 24, y: 2.2, z: 16, w: 0.8, h: 4.4, d: 18, kind: 'wall' },
      {
        id: 'fac_blast_door',
        x: 0,
        y: 2.2,
        z: -29,
        w: 6,
        h: 4.4,
        d: 0.8,
        kind: 'door',
        lockedByObjectiveId: 'fc_unlock_freight',
      },
    ],
    objectives: [
      {
        id: 'fc_find_valve',
        title: 'Collect Coolant Valve',
        description: 'Retrieve the pressure valve from West Storage.',
        kind: 'collect_item',
        x: -29,
        y: 1,
        z: -16,
        holdSeconds: 1.5,
      },
      {
        id: 'fc_restore_power',
        title: 'Restore Turbine Power',
        description: 'Restart the East Foundry main switchgear.',
        kind: 'restore_power',
        x: 29,
        y: 1,
        z: 14,
        holdSeconds: 2.5,
      },
      {
        id: 'fc_activate_press',
        title: 'Purge Steam Manifold',
        description: 'Install valve and depressurize the central turbine.',
        kind: 'activate_equipment',
        x: 0,
        y: 1,
        z: -6,
        requiresObjectiveId: 'fc_find_valve',
        holdSeconds: 2.5,
      },
      {
        id: 'fc_unlock_freight',
        title: 'Unlock Freight Lift',
        description: 'Open the north blast gate for extraction.',
        kind: 'unlock_area',
        x: 5,
        y: 1,
        z: -26,
        requiresObjectiveId: 'fc_restore_power',
        holdSeconds: 2.0,
      },
    ],
    extractionPoint: { x: 0, y: 0, z: -34, radius: 4.2 },
    survivorSpawns: [
      { x: 0, y: 0, z: 29 },
      { x: -4, y: 0, z: 30 },
      { x: 4, y: 0, z: 30 },
      { x: -8, y: 0, z: 28 },
      { x: 8, y: 0, z: 28 },
      { x: 0, y: 0, z: 32 },
    ],
    hunterSpawn: { x: -24, y: 0, z: -26 },
    patrolWaypoints: [
      { x: 0, z: 14 },
      { x: -26, z: 4 },
      { x: 26, z: 4 },
      { x: -28, z: -24 },
      { x: 26, z: -24 },
      { x: 0, z: -22 },
    ],
    creatures: [
      { id: 'rat_1', species: 'factory_rat', x: -10, y: 0, z: 10, patrolRadius: 7 },
      { id: 'rat_2', species: 'factory_rat', x: 10, y: 0, z: -20, patrolRadius: 7 },
      { id: 'rat_3', species: 'factory_rat', x: -24, y: 0, z: -8, patrolRadius: 6 },
      { id: 'bat_fc_1', species: 'bat', x: 0, y: 4.0, z: 2, patrolRadius: 10 },
    ],
  },

  mansion: {
    id: 'mansion',
    name: 'Mansion',
    subtitle: 'Blackwood Estate · Main Wing',
    description:
      'Grand Victorian foyer, twin staircases, portrait hallways, hidden study, and dusty parlor.',
    environmentTag: 'Gothic Estate · Candlelight & Shadows',
    durationSec: 480,
    bounds: { minX: -36, maxX: 36, minZ: -36, maxZ: 36 },
    fogColor: 0x0b0a0e,
    fogDensity: 0.038,
    ambientSky: 0x2b2833,
    ambientGround: 0x100e14,
    hasRain: false,
    colliders: [
      { id: 'man_n', x: 0, y: 2.5, z: -36, w: 72, h: 5, d: 1, kind: 'wall' },
      { id: 'man_s', x: 0, y: 2.5, z: 36, w: 72, h: 5, d: 1, kind: 'wall' },
      { id: 'man_w', x: -36, y: 2.5, z: 0, w: 1, h: 5, d: 72, kind: 'wall' },
      { id: 'man_e', x: 36, y: 2.5, z: 0, w: 1, h: 5, d: 72, kind: 'wall' },
      // Grand Foyer Pillars
      { id: 'pil_1', x: -8, y: 2.5, z: 10, w: 1.6, h: 5, d: 1.6, kind: 'pillar' },
      { id: 'pil_2', x: 8, y: 2.5, z: 10, w: 1.6, h: 5, d: 1.6, kind: 'pillar' },
      { id: 'pil_3', x: -8, y: 2.5, z: -6, w: 1.6, h: 5, d: 1.6, kind: 'pillar' },
      { id: 'pil_4', x: 8, y: 2.5, z: -6, w: 1.6, h: 5, d: 1.6, kind: 'pillar' },
      // Parlor & Hidden Study partitions
      { id: 'study_w', x: -18, y: 2.5, z: -14, w: 0.8, h: 5, d: 22, kind: 'wall' },
      { id: 'parlor_e', x: 18, y: 2.5, z: -14, w: 0.8, h: 5, d: 22, kind: 'wall' },
      // Grand staircase center block
      { id: 'stair_core', x: 0, y: 1.5, z: -18, w: 7, h: 3, d: 6, kind: 'prop' },
      {
        id: 'man_gate',
        x: 0,
        y: 2.2,
        z: -29,
        w: 6,
        h: 4.4,
        d: 0.8,
        kind: 'door',
        lockedByObjectiveId: 'mn_unlock_conservatory',
      },
    ],
    objectives: [
      {
        id: 'mn_find_crest',
        title: 'Find Silver Crest in Parlor',
        description: 'Locate the estate crest inside the east parlor.',
        kind: 'find_object',
        x: 26,
        y: 1,
        z: -10,
        holdSeconds: 1.5,
      },
      {
        id: 'mn_restore_power',
        title: 'Restore Cellar Generator',
        description: 'Engage the antique dynamo in the west wing.',
        kind: 'restore_power',
        x: -26,
        y: 1,
        z: 10,
        holdSeconds: 2.5,
      },
      {
        id: 'mn_activate_secret',
        title: 'Open Hidden Study Seal',
        description: 'Place the Silver Crest into the hidden study mechanism.',
        kind: 'activate_equipment',
        x: -26,
        y: 1,
        z: -22,
        requiresObjectiveId: 'mn_find_crest',
        holdSeconds: 2.5,
      },
      {
        id: 'mn_unlock_conservatory',
        title: 'Unlock Conservatory Gate',
        description: 'Unbolt the north iron doors to escape the estate.',
        kind: 'unlock_area',
        x: 4,
        y: 1,
        z: -26,
        requiresObjectiveId: 'mn_restore_power',
        holdSeconds: 2.0,
      },
    ],
    extractionPoint: { x: 0, y: 0, z: -33, radius: 4.2 },
    survivorSpawns: [
      { x: 0, y: 0, z: 26 },
      { x: -3, y: 0, z: 27 },
      { x: 3, y: 0, z: 27 },
      { x: -6, y: 0, z: 25 },
      { x: 6, y: 0, z: 25 },
      { x: 0, y: 0, z: 29 },
    ],
    hunterSpawn: { x: 24, y: 0, z: -26 },
    patrolWaypoints: [
      { x: 0, z: 14 },
      { x: -12, z: 4 },
      { x: 12, z: 4 },
      { x: -26, z: -18 },
      { x: 26, z: -18 },
      { x: 0, z: -24 },
    ],
    creatures: [
      { id: 'bat_mn_1', species: 'bat', x: 0, y: 4.2, z: 4, patrolRadius: 10 },
      { id: 'bat_mn_2', species: 'bat', x: -24, y: 3.8, z: -12, patrolRadius: 7 },
      { id: 'crawler_mn_1', species: 'ward_crawler', x: 24, y: 0, z: 4, patrolRadius: 7 },
    ],
  },
};

export function segmentIntersectsAABB2D(
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  box: { x: number; z: number; w: number; d: number }
): boolean {
  const minX = box.x - box.w / 2;
  const maxX = box.x + box.w / 2;
  const minZ = box.z - box.d / 2;
  const maxZ = box.z + box.d / 2;

  let t0 = 0;
  let t1 = 1;
  const dx = x2 - x1;
  const dz = z2 - z1;

  const checks: Array<[number, number]> = [
    [-dx, x1 - minX],
    [dx, maxX - x1],
    [-dz, z1 - minZ],
    [dz, maxZ - z1],
  ];

  for (const [p, q] of checks) {
    if (Math.abs(p) < 1e-8) {
      if (q < 0) return false;
    } else {
      const r = q / p;
      if (p < 0) {
        if (r > t1) return false;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return false;
        if (r < t1) t1 = r;
      }
    }
  }
  return t0 <= t1;
}

export function resolveCircleCollisions2D(
  x: number,
  z: number,
  radius: number,
  colliders: MapCollider[],
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number },
  unlockedDoorObjectiveIds: Set<string>
): { x: number; z: number } {
  let nx = Math.max(bounds.minX + radius, Math.min(bounds.maxX - radius, x));
  let nz = Math.max(bounds.minZ + radius, Math.min(bounds.maxZ - radius, z));

  for (const c of colliders) {
    if (c.kind === 'door' && c.lockedByObjectiveId && unlockedDoorObjectiveIds.has(c.lockedByObjectiveId)) {
      continue;
    }
    const minX = c.x - c.w / 2;
    const maxX = c.x + c.w / 2;
    const minZ = c.z - c.d / 2;
    const maxZ = c.z + c.d / 2;

    const closestX = Math.max(minX, Math.min(nx, maxX));
    const closestZ = Math.max(minZ, Math.min(nz, maxZ));
    const dx = nx - closestX;
    const dz = nz - closestZ;
    const distSq = dx * dx + dz * dz;

    if (distSq < radius * radius) {
      if (distSq > 1e-6) {
        const dist = Math.sqrt(distSq);
        const push = radius - dist;
        nx += (dx / dist) * push;
        nz += (dz / dist) * push;
      } else {
        // Inside AABB: push out along shallowest axis
        const penLeft = Math.abs(nx - minX);
        const penRight = Math.abs(maxX - nx);
        const penTop = Math.abs(nz - minZ);
        const penBot = Math.abs(maxZ - nz);
        const minPen = Math.min(penLeft, penRight, penTop, penBot);
        if (minPen === penLeft) nx = minX - radius;
        else if (minPen === penRight) nx = maxX + radius;
        else if (minPen === penTop) nz = minZ - radius;
        else nz = maxZ + radius;
      }
    }
  }
  return { x: nx, z: nz };
}
