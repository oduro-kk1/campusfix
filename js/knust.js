/* The real KNUST campus: buildings and boundary from OpenStreetMap (openstreetmap.org/copyright).
   Add a building by adding a line: name, latitude, longitude. */
'use strict';

const PLACES = Object.fromEntries([
  ["A-Block", 6.6728, -1.56552],
  ["Ablor Building", 6.67542, -1.56418],
  ["Aboagye Menyeh Complex", 6.67309, -1.56683],
  ["Adarkwa Building", 6.66843, -1.56545],
  ["Adu Building", 6.6739, -1.57123],
  ["Africa Hall", 6.68052, -1.57525],
  ["Africa Hall Market", 6.68008, -1.57478],
  ["AGRA Building", 6.67607, -1.5667],
  ["Akuafo Building", 6.67531, -1.56683],
  ["Andam Complex", 6.6824, -1.57214],
  ["Anglican Chapel", 6.6838, -1.5723],
  ["Animal Farm", 6.67302, -1.56584],
  ["Architecture Building", 6.67415, -1.56454],
  ["Arts Workshops", 6.6806, -1.57389],
  ["Ayeduase Gate", 6.67565, -1.56387],
  ["Ayim Complex", 6.66883, -1.56837],
  ["Bamfo-Kwakye Building", 6.6733, -1.56553],
  ["Brunei Bus Stop", 6.67042, -1.5742],
  ["CCB Bus Stop", 6.67513, -1.56457],
  ["Commercial Area", 6.68315, -1.57575],
  ["E.O. Asare Auditorium", 6.67656, -1.56438],
  ["Ebenezer Acquaye Building", 6.67456, -1.56568],
  ["Energy Annex", 6.67211, -1.56732],
  ["Engineering Study Tent", 6.67367, -1.56442],
  ["Ernestine Addy Disability Centre", 6.66986, -1.56657],
  ["Evans Anfom Auditorium", 6.67584, -1.56564],
  ["F.A. Kuffour Building", 6.67386, -1.56803],
  ["Graduate School Hostel", 6.67064, -1.57494],
  ["Hale and Hearty Sports Facility", 6.6815, -1.56922],
  ["Hall 7 (Chancellor's Hall)", 6.6794, -1.57362],
  ["ICIL Building", 6.67916, -1.56412],
  ["Independence Hall", 6.67715, -1.57175],
  ["Independence Hall Annex", 6.67822, -1.5715],
  ["J.K. Siaw Adjapong Building", 6.66982, -1.56757],
  ["Jubilee Mall", 6.68254, -1.57566],
  ["KNUST Fire Service Station", 6.68475, -1.5744],
  ["KNUST Islamic Center", 6.68241, -1.57124],
  ["KNUST Library Mall", 6.67733, -1.56619],
  ["KNUST Main Entrance", 6.68542, -1.57071],
  ["KNUST Students' Clinic", 6.68023, -1.57331],
  ["Kojo Botsio Building", 6.68321, -1.57634],
  ["KSB Bus Stop", 6.66931, -1.56722],
  ["Kumapley Building", 6.67259, -1.56499],
  ["Kwami Building", 6.67373, -1.56534],
  ["L. I. Andoh Block", 6.67533, -1.56487],
  ["Laing Building Complex", 6.67196, -1.56841],
  ["Law School Offices", 6.6818, -1.57252],
  ["Levine Building", 6.67356, -1.56527],
  ["Michael Nyame Social Centre", 6.68384, -1.57459],
  ["N Block", 6.6743, -1.56553],
  ["New Block Study Tent", 6.66677, -1.56803],
  ["New Pharmacy Building", 6.67404, -1.56727],
  ["Obesse-Jecty Block", 6.6746, -1.56837],
  ["Osei Tutu II Complex", 6.68624, -1.57336],
  ["Oteng-Seifah Lecture Theatre", 6.67423, -1.56507],
  ["Otumfuo Opoku Ware II Hall", 6.67038, -1.57337],
  ["Otumfuo Osei Agyemang Prempeh II Hall", 6.66983, -1.57406],
  ["Our Lady of the Holy Rosary Catholic Church", 6.68511, -1.57271],
  ["Owusu Ansah Complex", 6.67533, -1.56568],
  ["Pentecost Bus Stop", 6.67455, -1.56759],
  ["Petroleum Building", 6.67335, -1.56442],
  ["Prempeh II Library", 6.67521, -1.573],
  ["Protestant Chapel", 6.6838, -1.57279],
  ["Queen Elizabeth Hall Annex", 6.67762, -1.57464],
  ["Queen Elizabeth II Hall", 6.67661, -1.57446],
  ["Queens Hall Market", 6.67738, -1.57425],
  ["R.P. Baffour Complex", 6.68622, -1.57268],
  ["Republic Hall", 6.67817, -1.5736],
  ["Republic Hall Annex", 6.6788, -1.57332],
  ["RTEP Hostel", 6.67124, -1.57318],
  ["Saarah Mensah Auditorium", 6.66876, -1.56774],
  ["Senior Staff Club House KNUST", 6.67352, -1.57848],
  ["Shaba Hostel", 6.67155, -1.57294],
  ["Spring Hostel", 6.67138, -1.5725],
  ["SRC Hostel", 6.68123, -1.5714],
  ["Steven Paris Student Hostel", 6.67109, -1.57283],
  ["Tackie Building", 6.67425, -1.56665],
  ["Tek Credit Union", 6.68466, -1.57357],
  ["Tek Credit Union Hostel", 6.67087, -1.57545],
  ["Trevallion Block", 6.67429, -1.56468],
  ["Unity Hall", 6.67953, -1.57186],
  ["University Administration Building", 6.67479, -1.57136],
  ["University Hall (Katanga)", 6.67265, -1.57247],
  ["University Hall Annex", 6.67193, -1.57247],
  ["University Hospital", 6.68604, -1.57383],
  ["University Photocopy Unit", 6.68379, -1.57649],
  ["Wascal Building", 6.67229, -1.56544],
  ["Whitaker Building", 6.67379, -1.56694],
].map(([name, lat, lng]) => [name, { lat, lng }]));
const ELSEWHERE = 'Somewhere else on campus'; // needs a pin
const OUTDOORS = 'Outdoors'; // street lights, benches and so on: always pinned
const LOCATIONS = [...Object.keys(PLACES), ELSEWHERE];
const CENTRE = { lat: 6.6765, lng: -1.5695 }, GATE = PLACES['KNUST Main Entrance'];

/* The edge of the campus, as [latitude, longitude]. */
const BOUNDARY = [[6.67179,-1.58948],[6.67054,-1.58771],[6.67042,-1.58753],[6.66712,-1.58278],[6.66597,-1.58114],[6.66526,-1.58011],[6.66388,-1.57813],[6.66229,-1.57145],[6.66305,-1.56971],[6.66305,-1.56916],[6.66305,-1.56891],[6.66289,-1.56794],[6.66232,-1.56607],[6.6618,-1.56399],[6.66185,-1.56399],[6.66178,-1.56361],[6.66518,-1.56363],[6.66903,-1.56383],[6.67266,-1.56377],[6.67275,-1.56376],[6.67352,-1.56375],[6.67367,-1.56375],[6.67376,-1.56375],[6.67452,-1.56377],[6.67572,-1.56379],[6.67578,-1.5638],[6.6766,-1.56398],[6.67716,-1.5641],[6.67729,-1.56413],[6.67764,-1.56418],[6.6777,-1.56419],[6.67831,-1.56431],[6.67872,-1.56289],[6.67881,-1.56265],[6.67885,-1.5625],[6.67889,-1.56251],[6.67897,-1.56211],[6.6789,-1.5621],[6.67893,-1.56184],[6.67898,-1.56183],[6.67901,-1.56172],[6.67906,-1.5615],[6.67892,-1.55943],[6.67892,-1.55891],[6.67893,-1.55873],[6.67895,-1.55839],[6.67956,-1.55042],[6.67991,-1.5465],[6.6802,-1.543],[6.68014,-1.54297],[6.68036,-1.54069],[6.68061,-1.53857],[6.68075,-1.53818],[6.68086,-1.53799],[6.68101,-1.53782],[6.68159,-1.53754],[6.68198,-1.53724],[6.68401,-1.53474],[6.68638,-1.53258],[6.68643,-1.53237],[6.68914,-1.5334],[6.6916,-1.53451],[6.69255,-1.53437],[6.6928,-1.53493],[6.69302,-1.53483],[6.69536,-1.53755],[6.68881,-1.54619],[6.69009,-1.54688],[6.69061,-1.54724],[6.6915,-1.54764],[6.69143,-1.54799],[6.69157,-1.54826],[6.6919,-1.54877],[6.69231,-1.54909],[6.68844,-1.56278],[6.6865,-1.57062],[6.68668,-1.57374],[6.68669,-1.5738],[6.68675,-1.57487],[6.68496,-1.57607],[6.68439,-1.57643],[6.68315,-1.5772],[6.68302,-1.57729],[6.68278,-1.57744],[6.68273,-1.57747],[6.68272,-1.57747],[6.68235,-1.5778],[6.68234,-1.5778],[6.68229,-1.57811],[6.68189,-1.58061],[6.68163,-1.58223],[6.68097,-1.58643],[6.67563,-1.5882],[6.67179,-1.58948]];
/* A real walk, used by the "How it works" demonstration. */
const STORY_WALK = [[6.67479,-1.57125],[6.67498,-1.57125],[6.67497,-1.5707],[6.6751,-1.5705],[6.67509,-1.56925],[6.67505,-1.569],[6.67509,-1.56864],[6.67492,-1.56848],[6.67475,-1.56815],[6.67449,-1.5678],[6.67423,-1.56761],[6.67378,-1.56768],[6.67329,-1.56767],[6.6733,-1.56762],[6.67312,-1.56761],[6.67326,-1.56686]];

/* ---------- The fence ---------- */
const VICINITY = 1500; // metres outside the boundary from which people may still report (nearby hostels)
const PIN_SLACK = 100; // metres a pin may sit outside the boundary, to allow for GPS error
/* Metres from a point to the campus; 0 when it is inside. */
function offCampus(p) {
  const kx = 111320 * Math.cos(p.lat * Math.PI / 180), ky = 110574;
  let inside = false, best = Infinity;
  for (let i = 0, j = BOUNDARY.length - 1; i < BOUNDARY.length; j = i++) {
    const ax = (BOUNDARY[i][1] - p.lng) * kx, ay = (BOUNDARY[i][0] - p.lat) * ky, bx = (BOUNDARY[j][1] - p.lng) * kx, by = (BOUNDARY[j][0] - p.lat) * ky;
    if ((ay > 0) !== (by > 0) && 0 < (bx - ax) * -ay / (by - ay) + ax) inside = !inside;
    const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return inside ? 0 : best;
}
