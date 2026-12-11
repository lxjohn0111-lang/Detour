// Game data tables: items, upgrades, town projects, achievements, AI lines.

// shape: [w, h] in bed cells (0.4 m). weight in kg. value in bolts when sold.
export const ITEMS = {
  scrap:   { name: 'Scrap Metal', cat: 'Resource', shape: [1, 1], weight: 18, value: 6, color: '#a9a39a', icon: '⚙' },
  wood:    { name: 'Timber Bundle', cat: 'Resource', shape: [1, 3], weight: 30, value: 8, color: '#c99a63' },
  wire:    { name: 'Copper Wire', cat: 'Resource', shape: [1, 1], weight: 12, value: 10, color: '#e8c234' },
  circuit: { name: 'Circuit Board', cat: 'Tech', shape: [2, 2], weight: 8, value: 22, fragile: true, color: '#41c6a8' },
  battery: { name: 'Car Battery', cat: 'Tech', shape: [1, 2], weight: 22, value: 16, color: '#d94a3a' },
  fuel:    { name: 'Fuel Can', cat: 'Supply', shape: [1, 1], weight: 16, value: 7, color: '#e0663f' },
  glass:   { name: 'Glass Panes', cat: 'Resource', shape: [1, 2], weight: 20, value: 14, fragile: true, color: '#9fd8d8' },
  rubber:  { name: 'Old Tyre', cat: 'Resource', shape: [2, 2], weight: 14, value: 9, color: '#59575a' },
  engine:  { name: 'Engine Block', cat: 'Heavy', shape: [2, 2], weight: 95, value: 40, color: '#8f969a', heavy: 2 },
  aicore:  { name: 'AI Core', cat: 'Contraband', shape: [1, 2], weight: 10, value: 45, fragile: true, contraband: true, color: '#ff5a44' },
  crate:   { name: 'Supply Crate', cat: 'Cargo', shape: [2, 2], weight: 40, value: 30, color: '#c99a63' },
  tv:      { name: 'Retro TV', cat: 'Valuable', shape: [2, 2], weight: 24, value: 55, fragile: true, color: '#c28a5a' },
  gnome:   { name: 'Garden Gnome', cat: 'Valuable', shape: [1, 1], weight: 6, value: 38, fragile: true, color: '#d9473a' },
  duck:    { name: 'Rubber Duck', cat: 'Gift', shape: [1, 1], weight: 1, value: 25, color: '#f6cf3a' },
  vinyl:   { name: 'Record Player', cat: 'Valuable', shape: [1, 1], weight: 9, value: 48, fragile: true, color: '#7a4f34' },
  lamp:    { name: 'Desk Lamp', cat: 'Valuable', shape: [1, 1], weight: 4, value: 30, fragile: true, color: '#5fa8a0' },
  teapot:  { name: 'Fancy Teapot', cat: 'Valuable', shape: [1, 1], weight: 3, value: 42, fragile: true, color: '#f0ead8' },
};
export const MATERIALS = ['scrap', 'wood', 'wire', 'circuit', 'battery', 'fuel', 'glass', 'rubber', 'engine', 'aicore'];
export const VALUABLES = ['tv', 'gnome', 'duck', 'vinyl', 'lamp', 'teapot', 'crate'];

export const LOOT_TABLES = {
  road: [['scrap', 6], ['wood', 3], ['fuel', 3], ['rubber', 2], ['wire', 2], ['gnome', 0.4], ['battery', 0.8]],
  farm: [['wood', 5], ['fuel', 3], ['glass', 2], ['gnome', 1.5], ['teapot', 1], ['scrap', 2]],
  junkyard: [['scrap', 6], ['rubber', 3], ['engine', 1.5], ['battery', 2], ['tv', 1], ['wire', 2]],
  wrecks: [['scrap', 5], ['battery', 3], ['rubber', 3], ['engine', 1], ['glass', 1.5]],
  turbines: [['wire', 5], ['scrap', 3], ['circuit', 2], ['battery', 1]],
  orchard: [['wood', 5], ['glass', 1], ['lamp', 1], ['fuel', 1.5]],
  sunken: [['glass', 3], ['vinyl', 2], ['tv', 1.5], ['teapot', 1.5], ['lamp', 1.5], ['wire', 1.5]],
  dock: [['wood', 4], ['rubber', 3], ['fuel', 2], ['wire', 2], ['duck', 0.8]],
  lake: [['fuel', 4], ['scrap', 3], ['wood', 2]],
  raildepot: [['scrap', 4], ['engine', 2], ['wire', 3], ['battery', 2], ['fuel', 2]],
  canyon: [['aicore', 3], ['circuit', 3], ['scrap', 3]],
  mine: [['battery', 3], ['engine', 2], ['aicore', 1.5], ['wire', 2], ['scrap', 2]],
  ai: [['circuit', 4], ['aicore', 1.2], ['wire', 2], ['scrap', 2]],
  town: [['scrap', 3], ['wood', 3], ['glass', 1], ['fuel', 2], ['gnome', 0.5]],
};

// ----- upgrades: each level costs bolts + materials -----
export const UPGRADES = {
  engine: {
    name: 'Engine', desc: 'Top speed & pulling power', icon: 'engine', max: 5,
    levels: [
      { bolts: 60, mats: { scrap: 4 } }, { bolts: 140, mats: { scrap: 6, wire: 2 } }, { bolts: 300, mats: { scrap: 8, engine: 1 } },
      { bolts: 520, mats: { scrap: 10, engine: 1, circuit: 2 } }, { bolts: 900, mats: { engine: 2, circuit: 3, aicore: 1 } },
    ],
  },
  tires: {
    name: 'Tyres & Suspension', desc: 'Grip, off-road & lift', icon: 'rubber', max: 5,
    levels: [
      { bolts: 50, mats: { rubber: 2 } }, { bolts: 130, mats: { rubber: 3, scrap: 3 } }, { bolts: 260, mats: { rubber: 4, scrap: 5 } },
      { bolts: 480, mats: { rubber: 6, scrap: 6, wire: 2 } }, { bolts: 820, mats: { rubber: 8, engine: 1 } },
    ],
  },
  tank: {
    name: 'Fuel Tank', desc: 'Drive further between fill-ups', icon: 'fuel', max: 4,
    levels: [{ bolts: 50, mats: { scrap: 3 } }, { bolts: 120, mats: { scrap: 5, rubber: 1 } }, { bolts: 260, mats: { scrap: 7, fuel: 2 } }, { bolts: 500, mats: { scrap: 10, fuel: 4 } }],
  },
  bed: {
    name: 'Truck Bed', desc: 'Stack cargo one layer higher', icon: 'crate', max: 4,
    levels: [{ bolts: 80, mats: { wood: 3, scrap: 2 } }, { bolts: 200, mats: { wood: 5, scrap: 4 } }, { bolts: 420, mats: { wood: 8, scrap: 6 } }, { bolts: 800, mats: { wood: 10, scrap: 10, engine: 1 } }],
  },
  crane: {
    name: 'Crane Arm', desc: 'Reach, speed & lifting', icon: 'scrap', max: 4,
    levels: [{ bolts: 90, mats: { scrap: 4, wire: 1 } }, { bolts: 220, mats: { scrap: 6, wire: 3 } }, { bolts: 450, mats: { scrap: 8, circuit: 2, battery: 1 } }, { bolts: 850, mats: { engine: 1, circuit: 3, battery: 2 } }],
  },
  armor: {
    name: 'Armour', desc: 'Less damage, smash obstacles', icon: 'scrap', max: 3,
    levels: [{ bolts: 120, mats: { scrap: 6 } }, { bolts: 300, mats: { scrap: 10, rubber: 2 } }, { bolts: 650, mats: { scrap: 14, engine: 1 } }],
  },
};
// one-off tools / gadgets (unlock gates & features)
export const GADGETS = {
  cutter: { name: 'Front Cutter', desc: 'Saw through fallen trees and AI cables. Hold [F] near obstacles.', bolts: 40, mats: { scrap: 3 }, gate: 'tree' },
  snorkel: { name: 'Snorkel', desc: 'Breathe through deep water without stalling.', bolts: 180, mats: { rubber: 3, scrap: 4, wire: 1 }, gate: 'water' },
  plow: { name: 'Snow Plow', desc: 'Shove snow drifts and debris out of the way.', bolts: 320, mats: { scrap: 10, wood: 4 }, gate: 'snow' },
  jammer: { name: 'Signal Jammer', desc: 'Hide from Warden drones and pass laser barriers.', bolts: 450, mats: { circuit: 3, wire: 3, aicore: 1 }, gate: 'laser' },
  scanner: { name: 'Loot Scanner', desc: 'Pings nearby salvage on your minimap.', bolts: 150, mats: { circuit: 1, wire: 2 } },
  lightbar: { name: 'Light Bar', desc: 'Bright roof lights for the evening roads.', bolts: 90, mats: { glass: 2, wire: 1 } },
  net: { name: 'Cargo Net', desc: 'Nothing bounces out of the bed. Ever.', bolts: 110, mats: { rubber: 2, wire: 2 } },
  trailer: { name: 'Trailer', desc: 'Tow a trailer for a whole extra cargo grid.', bolts: 500, mats: { wood: 8, scrap: 8, rubber: 2 } },
};

export const BED_SIZES = [[4, 5, 1], [4, 5, 2], [4, 5, 3], [4, 5, 4], [4, 5, 5]]; // cols x rows x stack layers per bed level
export const TRAILER_SIZE = [4, 5, 2];
export const CELL = 0.36;

export const PROJECTS = [
  { id: 'pump', name: 'Water Pump', desc: 'Fresh water brings folks back.', mats: { scrap: 6, wire: 2 }, bolts: 40, income: 2 },
  { id: 'diner', name: 'Rosie\'s Diner', desc: 'Pie! Coffee! Gossip!', mats: { wood: 6, glass: 3, scrap: 5 }, bolts: 120, income: 4 },
  { id: 'greenhouse', name: 'Greenhouse', desc: 'Tomatoes the AI didn\'t schedule.', mats: { glass: 6, wood: 5, wire: 3 }, bolts: 200, income: 6 },
  { id: 'shelter', name: 'Cat Shelter', desc: 'A home for every rescued cat. Doubles cat perks.', mats: { wood: 8, rubber: 3, glass: 2 }, bolts: 260, income: 5 },
  { id: 'radio', name: 'Radio Mast', desc: 'Tunes in tunes. Reveals relays on the map.', mats: { circuit: 3, wire: 6, scrap: 8 }, bolts: 380, income: 8 },
  { id: 'windmill', name: 'Old Windmill', desc: 'Free power, free bolts.', mats: { scrap: 12, engine: 2, wire: 4 }, bolts: 600, income: 12 },
];

export const CAT_PERKS = {
  luck: '+10% chance of rare salvage', scrap: '+1 Scrap from scrap piles sometimes', fuel: '-10% fuel use', speed: '+3% top speed',
  bolts: '+10% sale prices', jammer: 'Drones take longer to notice you', armor: '-15% crash damage', crane: '+15% crane speed', xp: '+10% XP',
};

export const ACHIEVEMENTS = [
  { id: 'first_pick', name: 'Grabby', desc: 'Pick up your first item with the crane', bolts: 10 },
  { id: 'items_50', name: 'Hoarder', desc: 'Collect 50 items', bolts: 60 },
  { id: 'items_250', name: 'Scrap Baron', desc: 'Collect 250 items', bolts: 250 },
  { id: 'gate_1', name: 'Detour Ahead', desc: 'Get past your first sector wall', bolts: 40 },
  { id: 'all_gates', name: 'No Wall Holds Me', desc: 'Open every sector gate', bolts: 400 },
  { id: 'key_1', name: 'Override', desc: 'Recover your first Override Key', bolts: 80 },
  { id: 'cat_1', name: 'Cat Person', desc: 'Adopt your first cat', bolts: 30 },
  { id: 'cat_all', name: 'Crazy Cat Driver', desc: 'Adopt all 9 cats', bolts: 500 },
  { id: 'up_10', name: 'Tinkerer', desc: 'Buy 10 upgrades', bolts: 100 },
  { id: 'proj_3', name: 'Neighbourly', desc: 'Restore 3 town projects', bolts: 150 },
  { id: 'proj_all', name: 'Pebble Creek Reborn', desc: 'Restore every town project', bolts: 500 },
  { id: 'air', name: 'Hang Time', desc: 'Get 1.5 seconds of air', bolts: 25 },
  { id: 'honk_drone', name: 'Noise Complaint', desc: 'Honk at a Warden drone', bolts: 20 },
  { id: 'smash_50', name: 'Cone Zone', desc: 'Smash 50 cones, fences and barricades', bolts: 60 },
  { id: 'deliver_10', name: 'Courier', desc: 'Complete 10 requests', bolts: 120 },
  { id: 'hitch_5', name: 'Taxi Service', desc: 'Drive 5 hitchhikers home', bolts: 80 },
  { id: 'bolts_5000', name: 'Bolt Tycoon', desc: 'Earn 5,000 bolts in total', bolts: 200 },
  { id: 'km_20', name: 'Long Way Round', desc: 'Drive 20 km', bolts: 120 },
  { id: 'event_10', name: 'Weird Day', desc: 'Witness 10 random events', bolts: 60 },
  { id: 'spire', name: 'Talk to the Machine', desc: 'Reach the heart of the Spire', bolts: 1000 },
];

// The governing AI: MAPLE (Municipal Autonomous Planning & Logistics Engine)
export const MAPLE = {
  intro: [
    'Good morning, citizen. All roads are closed for your safety. Enjoy your stay.',
    'Reminder: unscheduled driving is discouraged. Scheduled driving is also discouraged.',
  ],
  idle: [
    'Your route has been optimised. Please enjoy the detour.',
    'Weather forecast: 100% chance of compliance.',
    'Today\'s mood has been set to: pleasant. Please adjust your face.',
    'Fun fact: I have catalogued 4,311 potholes. I love them all equally.',
    'Citizen, please stop hoarding scrap. Unless it makes you happy. Does it?',
    'Reminder: cats are not authorised passengers. I have given up on this rule.',
    'I have noticed you are driving. I have noted that I noticed.',
    'Traffic report: one truck. It is you. Traffic is terrible.',
    'Please rate your detour satisfaction from Great to Also Great.',
    'Cones are municipal property. Please stop smashing them so joyfully.',
    'Did you know? Honking does not make me drive faster. I do not drive.',
    'Your sector is beautiful today. I scheduled it.',
  ],
  gate: ['Sector wall integrity... less than ideal. Who did that?', 'You went around my wall. I am not upset. I am recalibrating.', 'That was a perfectly good obstacle.'],
  key: ['That key is municipal property. Please return it to... oh, you are collecting them.', 'Relay offline. I felt that. Mostly in my spreadsheets.', 'Another key? You are very organised. I respect organisation.'],
  drone: ['Warden unit dispatched. Please hold still and look innocent.', 'Contraband detected. Probably. Let us find out together.', 'A Warden will be with you shortly. Please enjoy its little lights.'],
  honk: ['Noise complaint logged. Filed. Laminated.', 'Please keep honking courteous.', 'That honk has been added to your permanent record. It is a nice honk.'],
  smash: ['That cone had a name.', 'Municipal barricade destroyed. I am writing a sad poem.', 'Please stop. Or at least do it stylishly.'],
  cat: ['A cat has boarded your vehicle. I cannot stop it. Nobody can.', 'Feline passenger detected. Morale increased by 12%.'],
  low_fuel: ['Fuel low. Have you tried walking? No? Fine.', 'Your tank is nearly empty. Like my inbox. I wish.'],
  upgrade: ['Unauthorised modification detected. It looks great though.', 'Your truck is becoming... capable. Interesting.'],
  spire: ['You made it. Come in. Mind the cables. I just dusted.'],
};

export const NPC_NAMES = ['Mabel', 'Otis', 'Juniper', 'Hank', 'Rosie', 'Wendell', 'Pip', 'Marigold', 'Clem', 'Dot', 'Ferris', 'Agnes', 'Bo', 'Lottie', 'Gus', 'Hazel', 'Rudy', 'Olive', 'Moe', 'Tilly'];
export const NPC_LINES = {
  greet: ['Well hey there, driver!', 'Oh! A truck! A real one!', 'Thank goodness, someone with wheels.', 'Mind the chickens.'],
  request: ['Could you fetch me {n} {item}? I\'ll make it worth your while.', 'I need {n} {item} before the AI schedules my afternoon.', 'Bring me {n} {item}, pretty please?'],
  thanks: ['You\'re a star!', 'Bless your bumpers!', 'I\'ll tell everyone about you!', 'Here, take these bolts. And a hug. Mostly bolts.'],
  hitch: ['Going my way? I need to get to {town}!', 'Hey! Ride to {town}? I\'ll pay in bolts and jokes.'],
  ride: ['So the AI scheduled my birthday for a Tuesday. In March. I was born in June.', 'Nice truck. Smells like adventure. And cat.', 'Do you ever think the AI is lonely?', 'My cousin tried to out-drive a Warden once. He\'s a mailbox now. Long story.', 'Are we there yet? Just kidding. Unless...?'],
};
