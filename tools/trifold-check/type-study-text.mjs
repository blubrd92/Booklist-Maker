/**
 * The words the type study measures and prints (chunk 9.1,
 * tools/trifold-check/type-study.mjs). All invented, except REAL_TITLES, which
 * is only measured and never printed.
 */

/**
 * One description per lib.mjs SAMPLE_TITLES entry, in order. `[...]` marks a
 * part that can be left out and still read as a finished blurb, so one list
 * can be set at any length (fitDescription) the way the drafter writes to a
 * target, instead of being chopped off mid-sentence.
 */
export const DESCRIPTIONS = [
  'A widowed beekeeper inherits a failing orchard[ on the Basque coast][, along with a feud older than the trees]. When the first frost arrives early, she must choose between selling up and trusting the[ silent] neighbor who set the fire.[ The bees have made up their minds.][ She has until spring to decide.]',
  'A night clerk at a[ crumbling] hotel logs the odd requests of guests who check in after midnight. Each note brings him closer to the one room nobody may book[, and to the reason he was hired].[ The lift has started stopping there by itself.][ The last guest never left.][ A sly, unsettling debut.]',
  'Poems about rain on bus windows, a grandmother’s[ kitchen] radio, and the[ quiet] weather that lives inside a family.[ They notice what most of us hurry past.][ A coat is left on a chair; a light burns in the wrong window.][ Short, plainspoken, and easy to read aloud.] Keep this one by the bed.',
  'A mapmaker’s daughter finds a town on her father’s last map that no road reaches.[ He never mentioned it.] Following it north means leaving everything she knows[, with a borrowed mule and a guide who lies for a living].[ Someone else has a copy and a day’s head start.][ Winter is on its way.]',
  'A home cook raising a[ blended] family of ten shares the recipes, budgets, and[ small] rituals that keep everyone fed.[ Most dishes take under an hour.][ Many come with a second life as tomorrow’s lunch.] Start with the lemon rice[, which has ended more than one argument at her table].[ Then make the soup.]',
  'On a moon that never turns, a teenage glider pilot races the storm line[ that divides endless day from endless night]. Winning means a seat off-world.[ Losing means staying with the family that needs her most.][ Her kite is older than she is.] And someone has[ very carefully] cut one of its wires.',
  'Three sisters return to the river town they swore never to see again, to scatter their mother’s ashes[ and settle her debts].[ The house is smaller now.][ The water is higher.][ The man at the ferry still knows their names.] What the river keeps, the town has waited[ thirty years] to say.',
  'A locksmith with a gift for finding what people have lost is hired to find the one thing she avoids[: her brother].[ The only clue is a key that fits nothing in the city.] A warm, funny novel about grief[, second chances] and the neighbors who bring casseroles[ whether you ask or not].[ They always do.]',
  'An engineer’s[ clear and surprising] tour of the machines inside every home[, from the refrigerator to the doorbell], and the people who first thought of them.[ One was a bored telephone clerk.][ One only wanted to keep the butter cold.] You will never look at a toaster[ in quite] the same way again.',
  'The summer before college, four friends repair a[ derelict] boat and sail it down the coast.[ They have six weeks and one good map.][ They have no radio.] A story of loyalty, jealousy and the one summer that was truly theirs.[ They take turns telling it, and rarely agree.][ Nobody tells the whole truth.]',
  'A retired coroner is called back to a[ small] town where every garden seems to have a body in it.[ The roses are magnificent.][ Nobody will say why.] A slow-burning mystery with a sharp ear for gossip[ and a detective who hates gardening].[ There is also a very patient dog.][ The last spade of earth is a shock.]',
  'Fifty letters from working librarians to the person who will one day have their desk.[ They are full of practical advice and private jokes.][ One explains the broken stapler.][ One is only a recipe.] Another[, near the end,] explains why its writer stayed for forty years[ after meaning to leave in one].',
  'In a city where every window holds a glass tiger, an apprentice[ glazier] learns to read the cracks.[ Her master calls them flaws.][ She thinks they are warnings.][ The oldest tiger is about to break.] A[ lavishly drawn] graphic novel about craft, fear and the nerve it takes to shatter something beautiful.',
  'A retired mail carrier sets out to deliver the eleven letters he never could.[ Some of the houses are gone.][ Some of the people have moved on.] Part road trip, part confession, his journey treats a lost afternoon as seriously as a mountain range[, and saves the hardest door for last].[ Bring tissues.]',
  'A fishing village on a failing coast forms a choir to keep itself together.[ None of them can read music.][ Half of them are not speaking.] Their songs[, recorded by a young researcher,] may be all that is left of a way of life the tide is about to take.[ Then the last boat fails to come home.]',
  'A patient guide to growing food in small spaces: balconies, windowsills and borrowed corners.[ It has seasonal plans and honest troubleshooting.][ Forty of the plants forgive a beginner.][ The drawings are lovely.] The[ quiet] reward is eating something you raised yourself[, even if it is one tomato].',
  'A laundromat attendant notices the same stranger folding the same blue shirt every Sunday.[ He never brings anything else.][ Then the shirt turns up without him.] What follows is a tender story of two lonely people[ and a machine that never quits].[ It asks who gets to be missed.][ Bring quarters.]',
  'A courier crosses a frozen country with a package she may not open and a pursuer she cannot shake.[ The rules are simple: no fires, no names.][ She has broken her own by the second night.] Spare, tense and[ surprisingly] tender, it turns one long road into a story about trust[ and what it costs to be warm].',
  'A bonesetter’s apprentice finds she can stitch the dead back to life, for an hour and a price.[ The guild calls it theft.][ The king calls it useful.][ Her mother calls it a mistake.] As the war comes home in carts, she must decide whose voices are worth hearing[, and whose are safer lost].[ The snow is no help.]',
  'An astronomer losing her sight has one winter to finish the star catalog her teacher began.[ Her new assistant is seventeen and careless.][ Only one person dares to tell her the truth.] A luminous novel about looking up[, letting go] and the[ strange] weight of light[ that left home long ago].',
];

/**
 * A marked description at `max` characters or a little less: the longest
 * reading of it that fits, over every choice of its optional parts.
 */
export function fitDescription(marked, max) {
  const parts = marked.split(/(\[[^\]]*\])/).filter(Boolean);
  const optional = parts.map((p, i) => (p.startsWith('[') ? i : -1)).filter(i => i >= 0);
  let best = '';
  for (let mask = 0; mask < 2 ** optional.length; mask++) {
    const text = parts
      .map((p, i) => (p.startsWith('[') ? (mask & (1 << optional.indexOf(i)) ? p.slice(1, -1) : '') : p))
      .join('');
    if (text.length <= max && text.length > best.length) best = text;
  }
  return best;
}

/**
 * Forty more titles beside SAMPLE_TITLES' twenty, as [title, author, call
 * number], so the study is not at the mercy of one list: author names of 6
 * to 24 letters, and the call numbers libraries really print (whole
 * surnames, three-letter cutters, Dewey numbers, collection prefixes).
 */
export const MORE_TITLES = [
  ['Harbor Lights', 'Ann Lee', 'FIC LEE'],
  ['The Clockmaker Who Forgot Tuesday', 'Benedikt Sorensen', 'FIC SORENSEN'],
  ['Ember', 'Joy Okafor', 'YA OKAFOR'],
  ['How to Mend a Roof in the Rain', 'Theodora Vance', '643.7 VAN'],
  ['The Girl with the Paper Lungs', 'Min-ji Hwang', 'FIC HWANG'],
  ['Six Ways Down the Mountain', 'Rafael Quintero', '796.52 QUI'],
  ['Salt Road', 'Ilse Brandt', 'MYS BRANDT'],
  ['Everything the Tide Brought Back', 'Catherine Llewellyn', 'FIC LLEWELLYN'],
  ['A Short History of Long Bridges', 'Desmond Achterberg', '624.2 ACH'],
  ['Marigold', 'Priya Nair', 'J NAIR'],
  ['The Orchard at the End of the War', 'Tomasz Wisniewski', 'FIC WISNIEWSKI'],
  ['Bright Little Bones', 'Cora Pike', 'MYS PIKE'],
  ['The Understudy', 'Gabrielle Fontaine', 'FIC FON'],
  ['Counting Sheep, Stealing Horses', 'Wade Harlan', 'WES HARLAN'],
  ['What My Grandmother Buried', 'Leilani Kahale', 'BIO KAHALE'],
  ['The Seventh Lighthouse', 'Ewan McAllister', 'FIC MCALLISTER'],
  ['Paper Moons Over Osaka', 'Haruto Nishimura', 'FIC NISHIMURA'],
  ['Good Bread', 'Sol Bauer', '641.815 BAU'],
  ['The Night Gardeners of Vela Station', 'Zainab Farouk', 'SF FAROUK'],
  ['Hush', 'Dana Cole', 'FIC COLE'],
  ['The Quiet Arithmetic of Birds', 'Margarethe Lindqvist', '598.15 LIN'],
  ['Wolves in the Ledger', 'Isaac Drummond', 'MYS DRUMMOND'],
  ['An Unreliable Guide to Lisbon', 'Beatriz Carvalho', '914.69 CAR'],
  ['The Cousins', 'Nia Bright', 'FIC BRIGHT'],
  ['Seven Letters to a Lost Astronaut', 'Alexandra Papadakis', 'SF PAPADAKIS'],
  ['Copper Sky', 'Luz Marin', 'FIC MARIN'],
  ['The Last Projectionist', 'Olivier Beaumont', 'FIC BEAUMONT'],
  ['Learning to Swim at Sixty', 'Joan Whitcombe', '797.21 WHI'],
  ['The Thief of Small Hours', 'Kofi Mensah', 'FAN MENSAH'],
  ['Magpie Winter', 'Una Doyle', 'FIC DOYLE'],
  ['Notes from an Empty Theater', 'Sebastian Krol', '792.02 KRO'],
  ['The Baker’s Second Life', 'Francesca Montanari', 'FIC MONTANARI'],
  ['Little Engines', 'Pete Ross', 'E ROSS'],
  ['Where the Wires End', 'Siobhan Gallagher', 'FIC GALLAGHER'],
  ['The Museum of Broken Clocks', 'Nikolai Petrov', 'FIC PETROV'],
  ['Red Clay, Blue Water', 'Loretta Simmons', 'BIO SIMMONS'],
  ['The Cartoonist’s Apprentice', 'Jun Takeda', 'GN TAKEDA'],
  ['Slow Trains', 'Elena Rossi', '385.09 ROS'],
  ['A Field Guide to Forgiveness', 'Marcus Delacroix', '158.2 DEL'],
  ['The Winter Ferry', 'Astrid Halvorsen', 'FIC HALVORSEN'],
];

/**
 * Twenty real titles as a library would list them [title, author, call
 * number], to check that the invented ones are not kinder than a real shelf.
 */
export const REAL_TITLES = [
  ['The Night Circus', 'Erin Morgenstern', 'FIC MORGENSTERN'],
  ['Americanah', 'Chimamanda Ngozi Adichie', 'FIC ADICHIE'],
  ['One Hundred Years of Solitude', 'Gabriel García Márquez', 'FIC GARCIA MARQUEZ'],
  ['Braiding Sweetgrass', 'Robin Wall Kimmerer', '305.597 KIMMERER'],
  ['The Warmth of Other Suns: The Epic Story of America’s Great Migration', 'Isabel Wilkerson', '304.809 WILKERSON'],
  ['Tomorrow, and Tomorrow, and Tomorrow', 'Gabrielle Zevin', 'FIC ZEVIN'],
  ['Pachinko', 'Min Jin Lee', 'FIC LEE'],
  ['The Immortal Life of Henrietta Lacks', 'Rebecca Skloot', '616.027 SKLOOT'],
  ['Station Eleven', 'Emily St. John Mandel', 'FIC MANDEL'],
  ['Educated: A Memoir', 'Tara Westover', 'BIO WESTOVER'],
  ['The Thursday Murder Club', 'Richard Osman', 'MYS OSMAN'],
  ['Klara and the Sun', 'Kazuo Ishiguro', 'FIC ISHIGURO'],
  ['The House in the Cerulean Sea', 'TJ Klune', 'SF KLUNE'],
  ['Born a Crime: Stories from a South African Childhood', 'Trevor Noah', 'BIO NOAH'],
  ['Mexican Gothic', 'Silvia Moreno-Garcia', 'FIC MORENO-GARCIA'],
  ['The Fifth Season', 'N. K. Jemisin', 'SF JEMISIN'],
  ['Say Nothing: A True Story of Murder and Memory in Northern Ireland', 'Patrick Radden Keefe', '364.152 KEEFE'],
  ['Beloved', 'Toni Morrison', 'FIC MORRISON'],
  ['A Gentleman in Moscow', 'Amor Towles', 'FIC TOWLES'],
  ['Circe', 'Madeline Miller', 'FIC MILLER'],
];
