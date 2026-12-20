/**
 * Names the meal reader knows that aren't foods of their own.
 *
 * BRAND_NAMES: makers and shops. Next to a food they only say whose it is ("land o lakes butter", "haribo gold
 * bears"), so the food is read and the name is kept with it. Names of more than one word are read as one word.
 *
 * SEARCH_NAMES: foods it knows it doesn't have, and that no food in the list is close to ("chapati", "pea milk",
 * "fish sauce"). Without them it would guess the nearest name ("chapati" as naan, "pea milk" as peas and milk); with
 * them the food is sent to search, with the nearest foods offered.
 */
export const BRAND_NAMES = [
  // dairy and eggs
  'eggland s best', 'egglands best', 'vital farms', 'pete and gerry s', 'land o lakes', 'kerrygold', 'tillamook', 'polly o',
  'frigo', 'sargento', 'kraft', 'horizon', 'organic valley', 'stonyfield', 'lifeway', 'yoplait', 'dannon', 'noosa', 'siggi s',
  'icelandic provisions', 'kite hill', 'silk', 'califia', 'califia farms', 'oatly', 'chobani', 'oikos', 'fage', 'two good', 'light and fit',
  'jack in the box', 'marie callender s', 'marie callenders', 'campbell s', 'campbells', 'progresso', 'stouffer s', 'stouffers', 'amy s', 'amys', 'banquet', 'hot pockets', 'totino s', 'red baron', 'tombstone', 'digiorno', 'cabot', 'daisy', 'breakstone s', 'good culture', 'darigold', 'carnation', 'eagle brand', 'nestle', 'coffee mate', 'coffeemate',
  'international delight', 'cool whip', 'reddi wip', 'babybel', 'laughing cow', 'boursin',
  // bread, cereal, grains
  'dave s killer', 'daves killer', 'nature s own', 'natures own', 'sara lee', 'pepperidge farm', 'arnold', 'martin s', 'martins',
  'thomas', 'thomas s', 'king s hawaiian', 'kings hawaiian', 'mission', 'guerrero', 'la banderita', 'food for life', 'ezekiel',
  'kellogg s', 'kelloggs', 'general mills', 'quaker', 'kashi', 'bear naked', 'nature valley', 'cascadian farm',
  'barilla', 'ronzoni', 'de cecco', 'rao s', 'raos', 'banza', 'annie s', 'annies', 'kraft', 'velveeta', 'ben s original', 'bens original',
  'uncle ben s', 'uncle bens', 'mahatma', 'zatarain s', 'zatarains', 'knorr', 'near east', 'eggo', 'kodiak',
  'kodiak cakes', 'aunt jemima', 'pearl milling', 'bisquick', 'krusteaz', 'pillsbury', 'birch benders',
  // meat and fish
  'oscar mayer', 'hillshire farm', 'hillshire', 'boar s head', 'boars head', 'land o frost', 'butterball', 'jennie o', 'jenny o',
  'ball park', 'hebrew national', 'nathan s', 'nathans', 'johnsonville', 'jimmy dean', 'bob evans', 'smithfield', 'hormel',
  'tyson', 'perdue', 'foster farms', 'just bare', 'applegate', 'aidells', 'al fresco', 'bubba', 'bubba burger', 'starkist',
  'bumble bee', 'chicken of the sea', 'safe catch', 'wild planet', 'gorton s', 'gortons', 'van de kamp s', 'trident', 'kirkland', 'beyond meat', 'morningstar', 'gardein', 'boca', 'quorn', 'tofurky', 'jack link s', 'jack links',
  'chomps', 'slim jim',
  // snacks, sweets
  'lay s', 'lays', 'ruffles', 'pringles', 'utz',
  'herr s', 'herrs', 'tostitos', 'doritos', 'mission', 'santitas', 'takis', 'sensible portions',
  'smartfood', 'skinnypop', 'skinny pop', 'boom chicka pop', 'orville', 'orville redenbacher', 'act ii', 'pop secret',
  'rold gold', 'snyder s', 'snyders', 'dot s', 'dots', 'nabisco', 'keebler', 'simple mills', 'triscuit', 'wheat thins', 'ritz',
  'quaker', 'lundberg', 'hershey s', 'hersheys', 'mars', 'nestle', 'lindt', 'ghirardelli', 'godiva', 'russell stover', 'hu',
  'lily s', 'lilys', 'haribo', 'trolli', 'black forest', 'sour patch', 'albanese', 'welch s', 'welchs', 'betty crocker',
  'little debbie', 'hostess', 'entenmann s', 'entenmanns', 'tastykake', 'pepperidge farm', 'famous amos', 'chips ahoy',
  'crumbl', 'insomnia', 'insomnia cookies', 'jell o', 'jello', 'snack pack', 'kozy shack',
  'ben and jerry s', 'ben and jerrys', 'ben jerry s', 'haagen dazs', 'breyers', 'blue bell', 'tillamook', 'turkey hill',
  'halo top', 'enlightened', 'nick s', 'friendly s', 'baskin robbins', 'cold stone', 'carvel', 'good humor', 'klondike', 'outshine', 'yasso', 'popsicle',
  // sauces and spreads
  'heinz', 'hellmann s', 'hellmanns', 'best foods', 'duke s', 'dukes', 'french s', 'frenchs', 'grey poupon', 'sweet baby ray s',
  'sweet baby rays', 'stubb s', 'stubbs', 'kc masterpiece', 'bull s eye', 'frank s', 'franks', 'frank s redhot', 'franks redhot',
  'tapatio', 'cholula', 'valentina', 'el yucateco', 'huy fong', 'kikkoman', 'la choy', 'kraft', 'hidden valley', 'ken s', 'kens',
  'marzetti', 'newman s own', 'newmans own', 'wish bone', 'wishbone', 'primal kitchen', 'bolthouse', 'prego', 'ragu', 'rao s',
  'classico', 'bertolli', 'old el paso', 'smucker s', 'smuckers', 'jif', 'skippy', 'justin s', 'justins', 'crazy richard s',
  'once again', 'nutella', 'mrs butterworth s', 'log cabin', 'crisco', 'bertolli', 'pompeian', 'chosen foods',
  // drinks and supplements
  'fairlife', 'premier', 'premier protein', 'core power', 'muscle milk', 'orgain', 'ensure', 'quest', 'barebells',
  'rxbar', 'pure protein', 'grenade', 'clif', 'think thin', 'gatorade', 'powerade', 'body armor',
  'bodyarmor', 'liquid iv', 'lmnt', 'nuun', 'optimum nutrition', 'dymatize', 'myprotein', 'my protein',
  'transparent labs', 'ghost', 'c4', 'cellucor', 'huel', 'soylent', 'orgain', 'garden of life', 'vital proteins', 'ag1',
  'athletic greens', 'nature made', 'centrum', 'one a day', 'olly', 'vitafusion', 'snapple', 'lipton', 'pure leaf', 'arizona',
  'gold peak', 'ocean spray', 'tropicana', 'minute maid', 'mott s', 'motts', 'capri sun', 'juicy juice', 'bolthouse farms', 'suja', 'lacroix', 'la croix', 'bubly', 'spindrift', 'waterloo', 'celsius', 'monster',
  'red bull', 'bang', 'reign', 'alani', 'c4', 'starbucks', 'dunkin', 'peet s', 'peets', 'folgers', 'maxwell house', 'nespresso',
  'keurig', 'chameleon', 'la colombe', 'stok', 'high brew',
];

export const SEARCH_NAMES = [
  // breakfast and eggs
  'egg foo young', 'egg souffle', 'scotch egg', 'shakshuka',  'bacon grease', 'dutch baby', 'dutch baby pancake',
  'german pancake', 'liege waffle', 'mochi waffle', 'cottage cheese pancakes',  'protein french toast',
  'pancake breakfast', 'congee', 'rice porridge', 'yorkshire pudding', 'bread pudding', 'hush puppies',
  // milk and dairy
  'canned coconut milk', 'pea milk', 'ripple milk', 'ripple', 'macadamia milk', 'rice milk', 'camel milk', 'hemp milk',
   'flax milk', 'yogurt bark', 'almond creamer',
  'cheese board', 'dulce de leche',
  // breads and grains
     'bagel sandwich', 'cauliflower tortilla', 'almond flour tortilla', 'egg white wrap', 'siete tortillas', 'swordfish steak',
  'chex mix', 'catalina crunch', 'three wishes', 'three wishes cereal',   'cacio e pepe',
  'pasta primavera', 'palmini', 'palmini noodles', 'shirataki', 'shirataki noodles', 'konjac', 'konjac noodles',
   'dan dan noodles', 'twice baked potato', 'loaded baked potato',  
  // meat and fish
  'chicken adobo', 'chicken gizzards', 'gizzards', 'roast duck', 'duck breast', 'chicken feet', 'beef tongue', 'veal',
  'veal cutlet', 'smothered pork chops', 'smothered pork chop', 'mexican chorizo',  'ham hock', 'turkey wings',
   'swordfish',  'smoked trout', 'rainbow trout', 'crawfish', 'crawfish boil', 'caviar',
  'mapo tofu', 'agedashi tofu', 'tofu skin', 'black eyed peas', 'lupini beans', 'mung beans', 'fava beans',
  'sesame seeds', 'pine nuts', 'wasabi peas', 'corn nuts', 'banana chips', 'freeze dried strawberries', 'freeze dried fruit',
  'star fruit',  'bean sprouts', 'hearts of palm',
  // salads
  'kale salad with dressing', 'three bean salad', 'waldorf salad', 'broccoli salad', 'nicoise salad', 'asian chicken salad',
  'antipasto salad', 'southwest salad', 'seaweed salad', 'chick fil a kale salad', 'kale crunch salad',
  // sweets
  'lemon sorbet', 'sorbet',  'cotton candy',   'angel food cake', 'tres leches',
  'strawberry shortcake', 'tres leches cake', 'pirates booty', 'bananas foster', 'protein donut', 'dessert hummus', 'fortune cookie', 'mango sticky rice',
  // sauces and spreads
  'fish sauce', 'a1', 'a1 steak sauce', 'steak sauce', 'enchilada sauce', 'vodka sauce', 'cocktail sauce', 'miso paste',
  'chili crisp', 'apple butter', 'biscoff spread', 'cookie butter', 'lemon curd', 'chocolate syrup', 'hersheys chocolate syrup',
     'balsamic glaze', 'balsamic vinegar', 'sweet relish', 'relish',
   
  // supplements and snacks
   'acv gummies', 'fiber gummies', 'quest protein chips', 'protein chips', 'whisps', 'whisps cheese crisps',
  // drinks
  'mushroom coffee', 'mango dragonfruit refresher', 'dragonfruit refresher', 'poppi soda', 'charged lemonade',
  'panera charged lemonade', 'vitamin water zero', 'non alcoholic beer', 'na beer',
  'twisted tea', 'athletic brewing', 'baja blast freeze',
  // restaurant and world food
  'chicken minis', 'cinnamon twists', 'unwich',  'you pick two', '3 finger combo', 'chile relleno', 'chili relleno',
     'linguine with clams', 'eggplant rollatini', 'chicken 65', 'larb', 'bun bo hue',
  'vermicelli bowl', 'lettuce wrap burger', 'lettuce wrap', 'bread bowl broccoli cheddar', 'jimmy johns unwich',
];
