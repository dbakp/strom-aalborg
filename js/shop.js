// The tuning garage: what there is to buy, what it costs and what each car carries.
export const KR = n => Math.round(n).toLocaleString('da-DK') + ' kr';
export const UPS = [['motor', 'Motor', 'More pull and top speed'], ['battery', 'Battery', 'Longer boost, faster charging'], ['tyres', 'Tyres', 'More grip in every corner'], ['weight', 'Weight', 'Quicker to turn and to launch']];
export const UPCOST = [7000, 20000, 42000, 80000];
export const LOOK = {
  finish: { name: 'Finish', free: 1, list: [[null, 'Factory'], ['metallic', 'Metallic'], ['gloss', 'Gloss'], ['matte', 'Matte', 3000], ['pearl', 'Pearl', 5000], ['chrome', 'Chrome', 0, 3]] },
  livery: { name: 'Livery', list: [[0, 'None'], [1, 'Twin stripes', 1500], [2, 'Side slash', 1500], [3, 'Black roof', 2000], [4, 'Fade', 3000], [5, 'Race number', 2500], [6, 'Fjord contours', 0, 5]] },
  rim: { name: 'Rims', list: [[0, 'Standard'], [1, 'Mesh', 2500], [2, 'Five deep', 3500], [3, 'Turbofan', 4500], [4, 'Split Y', 3000], [5, 'Multispoke', 3000], [6, 'Blade', 4000], [7, 'Steel', 800]] },
  spoiler: { name: 'Spoiler', list: [[1, 'Factory'], [0, 'Removed'], [2, 'Ducktail', 2500], [3, 'Wing', 4500], [4, 'Tall wing', 7000]] },
  kit: { name: 'Body kit', list: [[0, 'Standard'], [1, 'Wide sills', 6000], [2, 'Wide arches', 14000]] },
  glow: { name: 'Neon', color: 1, list: [[0, 'Off'], [0x18e0ff, 'Ice', 2500], [0x2b6bff, 'Blue', 2500], [0xb02bff, 'Violet', 2500], [0xff2a6d, 'Pink', 2500], [0xff5a1f, 'Orange', 2500], [0x4dff6a, 'Green', 2500], [0xffc21a, 'Crane yellow', 0, 0], [0xeef4ff, 'White-hot', 0, 4], [0xfffffe, 'All of them', 0, 6]] },
  color2: { name: 'Second colour', color: 1, free: 1, list: [[0x0c0d0f, 'Black'], [0xe9e7e1, 'White'], [0xb5121b, 'Red'], [0xd98a1c, 'Amber'], [0x1c6f8c, 'Teal'], [0x8c9094, 'Silver'], [0xc9a227, 'Gold', 0, 2]] },
  rimColor: { name: 'Rim colour', color: 1, free: 1, list: [[null, 'Factory'], [0xb9bcc2, 'Silver'], [0x0b0b0c, 'Black'], [0xe6e4de, 'White'], [0xa8762c, 'Bronze'], [0xb5121b, 'Red'], [0x18a7b5, 'Teal'], [0xc46a2e, 'Copper', 0, 1]] },
};
export const SLIDE = { drop: ['Ride height', 'Standard', 'Low'], tint: ['Window tint', 'Clear', 'Dark'] };
export const DEF = { finish: null, livery: 0, rim: 0, spoiler: 1, kit: 0, glow: 0, color2: 0x0c0d0f, rimColor: null, drop: 0, tint: .72 };
export const boss = (k, v) => LOOK[k].list.find(x => x[0] === v)?.[3]; // which boss has it, if any
export const price = (k, v) => LOOK[k].list.find(x => x[0] === v)?.[2] || 0;
export const PRIZE = [0, 6000, 4000, 2800, 1800, 1200, 800], LV = { easy: .8, normal: 1, hard: 1.35 };
const PER = { harbour: [235, 465, 920], bridge: [120, 300, 780], oldtown: [230, 540, 1040], hills: [500, 1000, 1850], vestby: [750, 1500, 2600], ostby: [850, 1700, 2800] };
export const goals = (km, id) => PER[id].map(v => Math.round(v * km / 50) * 50);
export const TECH = { lyn: ['215 kW', '62 kWh', '4.6 s', '1 640 kg', 'Rear'], klit: ['240 kW', '74 kWh', '5.9 s', '1 890 kg', 'All four'], fjord: ['330 kW', '96 kWh', '4.2 s', '2 060 kg', 'All four'], rav: ['350 kW', '71 kWh', '3.6 s', '1 590 kg', 'Rear'], storm: ['310 kW', '92 kWh', '3.9 s', '2 090 kg', 'All four'] };
