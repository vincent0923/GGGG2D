/* Gungang Gingang 2D v50 — Real Australian Wildlife Photography & Educational Field Guide */
(function () {
  const PHOTO_CACHE_KEY = 'gggg2d_wiki_photos_v50';
  // Clean up old v49 cache that stored rewritten 640px URLs
  try { localStorage.removeItem('gggg2d_wiki_photos_v49'); } catch (_) {}

  const photoCache = (() => {
    try { return JSON.parse(localStorage.getItem(PHOTO_CACHE_KEY) || '{}'); } catch (_) { return {}; }
  })();
  let batchPromise = null;

  const FIELD_GUIDE = {
    croc: {
      wiki: 'Saltwater_crocodile',
      sci: 'Crocodylus porosus',
      group: ['Reptile', '爬行动物', '爬行動物'],
      status: ['LC', 'Least Concern', '无危', '無危'],
      size: ['Up to 6 m · 1,000 kg', '最长 6 米 · 重达 1 吨', '最長 6 米 · 重達 1 噸'],
      habitat: ['Northern rivers, estuaries & coasts (NT, QLD, WA)', '澳洲北部河流、河口与海岸（北领地、昆州、西澳）', '澳洲北部河流、河口與海岸（北領地、昆州、西澳）'],
      diet: ['Carnivore (fish, birds, mammals)', '肉食性（鱼类、鸟类、哺乳动物）', '肉食性（魚類、鳥類、哺乳動物）'],
      fact: [
        'Its bite force is the strongest ever measured in any living animal, yet the muscles that open its jaws are weak enough to be held shut with a rubber band.',
        '咸水鳄拥有现存动物中最强的咬合力，但张开下巴的肌肉却很弱，一根橡皮筋就能套住它的嘴。',
        '鹹水鱷擁有現存動物中最強的咬合力，但張開下巴的肌肉卻很弱，一根橡皮筋就能套住牠的嘴。'
      ]
    },
    cassowary: {
      wiki: 'Southern_cassowary',
      sci: 'Casuarius casuarius',
      group: ['Flightless Bird', '大型走禽', '大型走禽'],
      status: ['VU', 'Vulnerable', '易危', '易危'],
      size: ['1.5–1.8 m tall · 60 kg', '高 1.5–1.8 米 · 重约 60 公斤', '高 1.5–1.8 米 · 重約 60 公斤'],
      habitat: ['Tropical rainforests of Far North Queensland', '昆士兰极北部的热带雨林', '昆士蘭極北部的熱帶雨林'],
      diet: ['Frugivore (fallen rainforest fruits)', '果食性（掉落的雨林果实）', '果食性（掉落的雨林果實）'],
      fact: [
        'Known as the "rainforest gardener": over 70 rainforest tree species rely on cassowaries to swallow and disperse their large seeds.',
        '被称为“雨林园丁”：超过 70 种雨林大果树木依靠食火鸡吞咽并传播种子才能繁衍。',
        '被稱為「雨林園丁」：超過 70 種雨林大果樹木依靠食火雞吞嚥並傳播種子才能繁衍。'
      ]
    },
    snake: {
      wiki: 'Eastern_brown_snake',
      sci: 'Pseudonaja textilis',
      group: ['Venomous Snake', '剧毒蛇类', '劇毒蛇類'],
      status: ['LC', 'Least Concern', '无危', '無危'],
      size: ['1.5–2.0 m long', '体长 1.5–2.0 米', '體長 1.5–2.0 米'],
      habitat: ['Grasslands, woodlands & farmlands (Eastern Australia)', '澳大利亚东部的草原、林地与农田', '澳大利亞東部的草原、林地與農田'],
      diet: ['Carnivore (mice, frogs, lizards)', '肉食性（老鼠、青蛙、蜥蜴）', '肉食性（老鼠、青蛙、蜥蜴）'],
      fact: [
        'The world’s second most venomous land snake. When cornered, it rears up into a distinctive S-shape before striking.',
        '世界第二毒的陆生蛇类。受惊无路可退时，它会昂起身体摆出标志性的“S”形警戒姿势。',
        '世界第二毒的陸生蛇類。受驚無路可退時，牠會昂起身體擺出標誌性的「S」形警戒姿勢。'
      ]
    },
    kangaroo: {
      wiki: 'Red_kangaroo',
      sci: 'Osphranter rufus',
      group: ['Marsupial', '有袋动物', '有袋動物'],
      status: ['LC', 'Least Concern', '无危', '無危'],
      size: ['Up to 1.8 m · 90 kg', '高可达 1.8 米 · 重约 90 公斤', '高可達 1.8 米 · 重約 90 公斤'],
      habitat: ['Arid & semi-arid inland plains across Australia', '澳大利亚内陆干旱与半干旱平原', '澳大利亞內陸乾旱與半乾旱平原'],
      diet: ['Herbivore (grasses & shrubs)', '草食性（青草与灌木）', '草食性（青草與灌木）'],
      fact: [
        'Its massive tail acts as a "fifth leg" when walking slowly, and its springy Achilles tendons recycle energy so hopping uses less oxygen at high speed.',
        '红袋鼠粗壮的尾巴在慢走时就像“第五条腿”，富有弹性的跟腱能储存弹跳能量，跑得越快反而越省力。',
        '紅袋鼠粗壯的尾巴在慢走時就像「第五條腿」，富有彈性的跟腱能儲存彈跳能量，跑得越快反而越省力。'
      ]
    },
    dingo: {
      wiki: 'Dingo',
      sci: 'Canis lupus dingo',
      group: ['Wild Canid', '野生犬科', '野生犬科'],
      status: ['VU', 'Vulnerable', '易危', '易危'],
      size: ['52–60 cm at shoulder · 15 kg', '肩高 52–60 厘米 · 重约 15 公斤', '肩高 52–60 厘米 · 重約 15 公斤'],
      habitat: ['Deserts, forests & beaches across mainland Australia', '澳大利亚大陆的沙漠、森林与海滩', '澳大利亞大陸的沙漠、森林與海灘'],
      diet: ['Carnivore (kangaroos, rabbits, birds)', '肉食性（袋鼠、野兔、鸟类）', '肉食性（袋鼠、野兔、鳥類）'],
      fact: [
        'Unlike domestic dogs, dingoes have flexible wrists that let them turn doorknobs and climb trees, and they communicate mostly by howling.',
        '与家犬不同，澳洲野犬的手腕非常灵活，甚至能拧开门把手或爬树；它们很少吠叫，主要靠嚎叫交流。',
        '與家犬不同，澳洲野犬的手腕非常靈活，甚至能擰開門把手或爬樹；牠們很少吠叫，主要靠嚎叫交流。'
      ]
    },
    devil: {
      wiki: 'Tasmanian_devil',
      sci: 'Sarcophilus harrisii',
      group: ['Carnivorous Marsupial', '食肉有袋动物', '食肉有袋動物'],
      status: ['EN', 'Endangered', '濒危', '瀕危'],
      size: ['55–65 cm long · 8–12 kg', '体长 55–65 厘米 · 重 8–12 公斤', '體長 55–65 厘米 · 重 8–12 公斤'],
      habitat: ['Forests & coastal scrublands of Tasmania', '塔斯马尼亚的森林与沿海灌木丛', '塔斯馬尼亞的森林與沿海灌木叢'],
      diet: ['Scavenger & predator (eats bones and all)', '食腐与捕猎（连骨头都能嚼碎）', '食腐與捕獵（連骨頭都能嚼碎）'],
      fact: [
        'They store extra body fat in their thick tails — a plump tail is a sign of a healthy Tasmanian devil.',
        '塔斯马尼亚恶魔会把多余的脂肪储存在尾巴里，尾巴越粗胖说明身体越健康。',
        '塔斯馬尼亞惡魔會把多餘的脂肪儲存在尾巴裡，尾巴越粗胖說明身體越健康。'
      ]
    },
    emu: {
      wiki: 'Emu',
      sci: 'Dromaius novaehollandiae',
      group: ['Flightless Bird', '大型走禽', '大型走禽'],
      status: ['LC', 'Least Concern', '无危', '無危'],
      size: ['1.5–1.9 m tall · 40 kg', '高 1.5–1.9 米 · 重约 40 公斤', '高 1.5–1.9 米 · 重約 40 公斤'],
      habitat: ['Open woodlands & grasslands across mainland Australia', '澳大利亚大陆的疏林与草原', '澳大利亞大陸的疏林與草原'],
      diet: ['Omnivore (seeds, fruit, insects)', '杂食性（种子、浆果、昆虫）', '雜食性（種子、漿果、昆蟲）'],
      fact: [
        'Emus cannot walk backwards — which is why the emu and kangaroo were chosen for the Australian Coat of Arms to symbolize a nation always moving forward.',
        '鸸鹋无法倒退行走，因此它和袋鼠一起登上了澳大利亚国徽，象征国家永远向前迈进。',
        '鴯鶓無法倒退行走，因此牠和袋鼠一起登上了澳大利亞國徽，象徵國家永遠向前邁進。'
      ]
    },
    goanna: {
      wiki: 'Lace_monitor',
      sci: 'Varanus varius',
      group: ['Monitor Lizard', '巨蜥科', '巨蜥科'],
      status: ['LC', 'Least Concern', '无危', '無危'],
      size: ['Up to 2.0 m long · 14 kg', '体长可达 2 米 · 重达 14 公斤', '體長可達 2 米 · 重達 14 公斤'],
      habitat: ['Eucalypt forests of Eastern Australia', '澳大利亚东部的桉树林', '澳大利亞東部的桉樹林'],
      diet: ['Carnivore (eggs, insects, small mammals)', '肉食性（鸟蛋、昆虫、小型哺乳动物）', '肉食性（鳥蛋、昆蟲、小型哺乳動物）'],
      fact: [
        'Female lace monitors dig into active termite mounds to lay their eggs; the termites reseal the mound, creating a warm, safe incubator.',
        '雌性花斑巨蜥会把蛋产在白蚁丘里，白蚁修补蚁丘后正好为蜥蜴蛋提供了恒温又安全的“孵化箱”。',
        '雌性花斑巨蜥會把蛋產在白蟻丘裡，白蟻修補蟻丘後正好為蜥蜴蛋提供了恆溫又安全的「孵化箱」。'
      ]
    },
    wombat: {
      wiki: 'Common_wombat',
      sci: 'Vombatus ursinus',
      group: ['Burrowing Marsupial', '穴居有袋动物', '穴居有袋動物'],
      status: ['LC', 'Least Concern', '无危', '無危'],
      size: ['80–115 cm long · 25–35 kg', '体长 80–115 厘米 · 重 25–35 公斤', '體長 80–115 厘米 · 重 25–35 公斤'],
      habitat: ['Temperate forests & heathlands (SE Australia & TAS)', '澳洲东南部与塔斯马尼亚温带森林', '澳洲東南部與塔斯馬尼亞溫帶森林'],
      diet: ['Herbivore (native grasses & roots)', '草食性（原生草类与植物根茎）', '草食性（原生草類與植物根莖）'],
      fact: [
        'Wombats are the only known animals that make cube-shaped droppings — the flat sides stop them from rolling off rocks used to mark territory.',
        '袋熊是已知唯一会拉出正方体粪便的动物，方正的形状能防止粪便从标记领地的石头上滚落。',
        '袋熊是已知唯一會拉出正方體糞便的動物，方正的形狀能防止糞便從標記領地的石頭上滾落。'
      ]
    },
    wallaby: {
      wiki: 'Red-necked_wallaby',
      sci: 'Notamacropus rufogriseus',
      group: ['Marsupial', '有袋动物', '有袋動物'],
      status: ['LC', 'Least Concern', '无危', '無危'],
      size: ['70–90 cm tall · 15–20 kg', '高 70–90 厘米 · 重 15–20 公斤', '高 70–90 厘米 · 重 15–20 公斤'],
      habitat: ['Coastal forests, rocky hills & bushland edges', '沿海森林、岩石山丘与灌木林边缘', '沿海森林、岩石山丘與灌木林邊緣'],
      diet: ['Herbivore (grasses, leaves & herbs)', '草食性（青草、嫩叶与草本植物）', '草食性（青草、嫩葉與草本植物）'],
      fact: [
        'Wallabies have smaller, more agile hind feet than kangaroos, built for quick turns through dense forest rather than open plains.',
        '相比适合开阔平原长跑的袋鼠，沙袋鼠的后脚更紧凑灵活，专为在茂密林间快速转弯而生。',
        '相比適合開闊平原長跑的袋鼠，沙袋鼠的後腳更緊湊靈活，專為在茂密林間快速轉彎而生。'
      ]
    },
    quokka: {
      wiki: 'Quokka',
      sci: 'Setonix brachyurus',
      group: ['Marsupial', '有袋动物', '有袋動物'],
      status: ['VU', 'Vulnerable', '易危', '易危'],
      size: ['40–54 cm long · 2.5–5 kg', '体长 40–54 厘米 · 重 2.5–5 公斤', '體長 40–54 厘米 · 重 2.5–5 公斤'],
      habitat: ['Rottnest Island & SW Western Australia', '西澳罗特尼斯岛及西南部灌丛', '西澳羅特尼斯島及西南部灌叢'],
      diet: ['Herbivore (leaves, stems & bark)', '草食性（树叶、嫩茎与树皮）', '草食性（樹葉、嫩莖與樹皮）'],
      fact: [
        'Rottnest Island literally means "Rat’s Nest" in Dutch — 17th-century explorers mistook quokkas for giant rats!',
        '珀斯外海的罗特尼斯岛（Rottnest）在荷兰语里意思是“老鼠窝”，因为 17 世纪的航海家把短尾矮袋鼠误认成了大老鼠。',
        '珀斯外海的羅特尼斯島（Rottnest）在荷蘭語裡意思是「老鼠窩」，因為 17 世紀的航海家把短尾矮袋鼠誤認成了大老鼠。'
      ]
    },
    koala: {
      wiki: 'Koala',
      sci: 'Phascolarctos cinereus',
      group: ['Arboreal Marsupial', '树栖有袋动物', '樹棲有袋動物'],
      status: ['VU', 'Vulnerable', '易危', '易危'],
      size: ['60–85 cm · 6–14 kg', '体长 60–85 厘米 · 重 6–14 公斤', '體長 60–85 厘米 · 重 6–14 公斤'],
      habitat: ['Eucalyptus woodlands of Eastern & Southern Australia', '澳大利亚东部与南部的桉树林', '澳大利亞東部與南部的桉樹林'],
      diet: ['Folivore (toxic eucalyptus leaves)', '叶食性（专吃含毒素的桉树叶）', '葉食性（專吃含毒素的桉樹葉）'],
      fact: [
        'Koalas have fingerprints almost indistinguishable from human ones, and two opposable thumbs on each hand for gripping smooth tree trunks.',
        '考拉拥有几乎与人类难以区分的指纹，每只前爪还长着两根对生拇指，方便牢牢抱住光滑的桉树干。',
        '考拉擁有幾乎與人類難以區分的指紋，每隻前爪還長著兩根對生拇指，方便牢牢抱住光滑的桉樹幹。'
      ]
    },
    platypus: {
      wiki: 'Platypus',
      sci: 'Ornithorhynchus anatinus',
      group: ['Monotreme', '单孔目哺乳动物', '單孔目哺乳動物'],
      status: ['NT', 'Near Threatened', '近危', '近危'],
      size: ['40–55 cm long · 1–2.4 kg', '体长 40–55 厘米 · 重 1–2.4 公斤', '體長 40–55 厘米 · 重 1–2.4 公斤'],
      habitat: ['Freshwater rivers & creeks (Eastern Australia & TAS)', '澳大利亚东部与塔斯马尼亚的淡水溪流', '澳大利亞東部與塔斯馬尼亞的淡水溪流'],
      diet: ['Carnivore (yabbies, worms, insect larvae)', '肉食性（淡水螯虾、蠕虫、水生昆虫）', '肉食性（淡水螯蝦、蠕蟲、水生昆蟲）'],
      fact: [
        'It hunts underwater with its eyes, ears, and nostrils shut tight — sensing the tiny electric fields of prey using electroreceptors in its bill.',
        '鸭嘴兽潜入水下时会紧闭双眼、耳朵和鼻孔，完全靠嘴上的电感受器探测猎物肌肉发出的微弱电流。',
        '鴨嘴獸潛入水下時會緊閉雙眼、耳朵和鼻孔，完全靠嘴上的電感受器探測獵物肌肉發出的微弱電流。'
      ]
    },
    possum: {
      wiki: 'Common_brushtail_possum',
      sci: 'Trichosurus vulpecula',
      group: ['Nocturnal Marsupial', '夜行有袋动物', '夜行有袋動物'],
      status: ['LC', 'Least Concern', '无危', '無危'],
      size: ['35–55 cm body · 1.5–4 kg', '体长 35–55 厘米 · 重 1.5–4 公斤', '體長 35–55 厘米 · 重 1.5–4 公斤'],
      habitat: ['Forests, city parks & Melbourne suburban roofs', '森林、城市公园以及澳洲郊区屋顶', '森林、城市公園以及澳洲郊區屋頂'],
      diet: ['Omnivore (leaves, fruit, flowers)', '杂食性（树叶、水果、花朵）', '雜食性（樹葉、水果、花朵）'],
      fact: [
        'Their prehensile tail acts like a grappling hook on branches, and they are famously vocal at night in Australian backyards.',
        '负鼠的卷尾像抓钩一样能缠住树枝；在澳大利亚居民区的夜晚，常能听到它们在屋顶上走动和嘶叫。',
        '負鼠的捲尾像抓鉤一樣能纏住樹枝；在澳大利亞居民區的夜晚，常能聽到牠們在屋頂上走動和嘶叫。'
      ]
    },
    sheep: {
      wiki: 'Merino',
      sci: 'Ovis aries',
      group: ['Livestock Mammal', '家畜哺乳动物', '家畜哺乳動物'],
      status: ['LC', 'Domesticated', '家养品种', '家養品種'],
      size: ['65–80 cm at shoulder · 50–90 kg', '肩高 65–80 厘米 · 重 50–90 公斤', '肩高 65–80 厘米 · 重 50–90 公斤'],
      habitat: ['Pastoral stations across SA, NSW, VIC & WA', '南澳、新州、维州与西澳的牧场', '南澳、新州、維州與西澳的牧場'],
      diet: ['Herbivore (pasture grasses)', '草食性（牧草）', '草食性（牧草）'],
      fact: [
        'Merino wool fibres are finer than a human hair; Australia still produces the majority of the world’s finest merino wool.',
        '美利奴羊毛纤维比人类头发丝还细，澳大利亚至今仍是全球顶级美利奴羊毛的最大产地。',
        '美利奴羊毛纖維比人類頭髮絲還細，澳大利亞至今仍是全球頂級美利奴羊毛的最大產地。'
      ]
    },
    greatwhite: {
      wiki: 'Great_white_shark',
      sci: 'Carcharodon carcharias',
      group: ['Apex Shark', '顶级掠食鲨鱼', '頂級掠食鯊魚'],
      status: ['VU', 'Vulnerable', '易危', '易危'],
      size: ['4–6 m long · up to 2,000 kg', '体长 4–6 米 · 重达 2 吨', '體長 4–6 米 · 重達 2 噸'],
      habitat: ['Temperate southern & coastal Australian waters', '澳大利亚南部及沿岸温带海域', '澳大利亞南部及沿岸溫帶海域'],
      diet: ['Carnivore (seals, sea lions, large fish)', '肉食性（海豹、海狮、大型鱼类）', '肉食性（海豹、海獅、大型魚類）'],
      fact: [
        'Great whites can warm their swimming muscles above the surrounding ocean temperature, letting them cruise cold southern waters at high speed.',
        '大白鲨能将游泳肌肉的温度维持在高于海水的水平，因此在寒冷的澳洲南部海域也能高速巡航。',
        '大白鯊能將游泳肌肉的溫度維持在高於海水的水平，因此在寒冷的澳洲南部海域也能高速巡航。'
      ]
    },
    tiger: {
      wiki: 'Tiger_shark',
      sci: 'Galeocerdo cuvier',
      group: ['Shark', '鲨鱼', '鯊魚'],
      status: ['NT', 'Near Threatened', '近危', '近危'],
      size: ['3.5–4.5 m long · 500+ kg', '体长 3.5–4.5 米 · 重超 500 公斤', '體長 3.5–4.5 米 · 重超 500 公斤'],
      habitat: ['Tropical & subtropical reefs (QLD, WA, NT)', '昆州、西澳与北领地热带及亚热带海域', '昆州、西澳與北領地熱帶及亞熱帶海域'],
      diet: ['Opportunistic carnivore (turtles, rays, fish)', '机会主义肉食（海龟、鳐鱼、鱼类）', '機會主義肉食（海龜、鰩魚、魚類）'],
      fact: [
        'Its serrated, notched teeth work like a can-opener and can slice right through the hard shell of a sea turtle.',
        '虎鲨带锯齿的弯钩状牙齿像开罐器一样锋利，连坚硬的海龟壳都能直接咬穿。',
        '虎鯊帶鋸齒的彎鉤狀牙齒像開罐器一樣鋒利，連堅硬的海龜殼都能直接咬穿。'
      ]
    },
    bullshark: {
      wiki: 'Bull_shark',
      sci: 'Carcharhinus leucas',
      group: ['Shark', '鲨鱼', '鯊魚'],
      status: ['VU', 'Vulnerable', '易危', '易危'],
      size: ['2.4–3.4 m long · 130–230 kg', '体长 2.4–3.4 米 · 重 130–230 公斤', '體長 2.4–3.4 米 · 重 130–230 公斤'],
      habitat: ['Coastal waters, estuaries & rivers (e.g. Brisbane River)', '近海、河口及淡水河道（如布里斯班河）', '近海、河口及淡水河道（如布里斯班河）'],
      diet: ['Carnivore (bony fish, smaller sharks, rays)', '肉食性（硬骨鱼、小型鲨鱼、鳐鱼）', '肉食性（硬骨魚、小型鯊魚、鰩魚）'],
      fact: [
        'Special kidney adaptations allow bull sharks to switch seamlessly between salt water and fresh water, swimming hundreds of kilometres upriver.',
        '特殊的肾脏调节能力让公牛鲨能在海水与淡水间自由切换，甚至逆流游入内陆河流数百公里。',
        '特殊的腎臟調節能力讓公牛鯊能在海水與淡水間自由切換，甚至逆流游入內陸河流數百公里。'
      ]
    },
    hammerhead: {
      wiki: 'Scalloped_hammerhead',
      sci: 'Sphyrna lewini',
      group: ['Shark', '鲨鱼', '鯊魚'],
      status: ['CR', 'Critically Endangered', '极危', '極危'],
      size: ['2.5–3.7 m long · 150 kg', '体长 2.5–3.7 米 · 重约 150 公斤', '體長 2.5–3.7 米 · 重約 150 公斤'],
      habitat: ['Warm coastal & offshore waters of Northern Australia', '澳大利亚北部温暖的近海与外海', '澳大利亞北部溫暖的近海與外海'],
      diet: ['Carnivore (stingrays, squid, fish)', '肉食性（黄貂鱼、鱿鱼、鱼类）', '肉食性（黃貂魚、魷魚、魚類）'],
      fact: [
        'Its wide T-shaped head gives it 360-degree vision and acts like a biological metal detector for finding stingrays buried under the sand.',
        '锤头鲨宽大的“T”字形头部不仅赋予它近 360 度视野，还像一台生物金属探测器，能精准定位埋在沙底的鳐鱼。',
        '錘頭鯊寬大的「T」字形頭部不僅賦予牠近 360 度視野，還像一台生物金屬探測器，能精準定位埋在沙底的鰩魚。'
      ]
    },
    greynurse: {
      wiki: 'Sand_tiger_shark',
      sci: 'Carcharias taurus',
      group: ['Shark', '鲨鱼', '鯊魚'],
      status: ['CR', 'Critically Endangered', '极危', '極危'],
      size: ['2.2–3.2 m long · 160 kg', '体长 2.2–3.2 米 · 重约 160 公斤', '體長 2.2–3.2 米 · 重約 160 公斤'],
      habitat: ['Rocky reefs & gutters off NSW & QLD', '新州与昆州外海的岩礁沟槽', '新州與昆州外海的岩礁溝槽'],
      diet: ['Carnivore (fish, crabs, squid)', '肉食性（鱼类、螃蟹、鱿鱼）', '肉食性（魚類、螃蟹、魷魚）'],
      fact: [
        'Despite its fierce-looking protruding teeth, it is gentle and slow-moving — and it swallows air at the surface to hover effortlessly underwater.',
        '别看护士鲨满嘴獠牙外露，其实性情非常温顺；它会到水面吞咽空气储存在胃里，好让自己像潜水艇一样悬停水中。',
        '別看護士鯊滿嘴獠牙外露，其實性情非常溫順；牠會到水面吞嚥空氣儲存在胃裡，好讓自己像潛水艇一樣懸停水中。'
      ]
    },
    blueringed: {
      wiki: 'Blue-ringed_octopus',
      sci: 'Hapalochlaena maculosa',
      group: ['Cephalopod', '头足纲软体动物', '頭足綱軟體動物'],
      status: ['LC', 'Least Concern', '无危', '無危'],
      size: ['Golf-ball sized · 12–20 cm arms', '高尔夫球大小 · 腕展 12–20 厘米', '高爾夫球大小 · 腕展 12–20 厘米'],
      habitat: ['Tide pools & shallow rocky reefs around Australia', '澳大利亚沿岸潮汐池与浅海岩礁', '澳大利亞沿岸潮汐池與淺海岩礁'],
      diet: ['Carnivore (small crabs & shrimp)', '肉食性（小螃蟹与小虾）', '肉食性（小螃蟹與小蝦）'],
      fact: [
        'Normally camouflaged in dull brown, it flashes iridescent blue rings in a fraction of a second as a warning — its tetrodotoxin has no antidote.',
        '平时呈灰褐色伪装，受惊时会在瞬间闪亮出霓虹般的蓝色环纹发出警告，其河豚毒素目前没有解药。',
        '平時呈灰褐色偽裝，受驚時會在瞬間閃亮出霓虹般的藍色環紋發出警告，其河豚毒素目前沒有解藥。'
      ]
    },
    dolphin: {
      wiki: 'Indo-Pacific_bottlenose_dolphin',
      sci: 'Tursiops aduncus',
      group: ['Marine Mammal', '海洋哺乳动物', '海洋哺乳動物'],
      status: ['NT', 'Near Threatened', '近危', '近危'],
      size: ['2.2–2.6 m long · 180–230 kg', '体长 2.2–2.6 米 · 重 180–230 公斤', '體長 2.2–2.6 米 · 重 180–230 公斤'],
      habitat: ['Bays, estuaries & coastal waters across Australia', '澳大利亚各地海湾、河口与近海', '澳大利亞各地海灣、河口與近海'],
      diet: ['Carnivore (fish, squid, octopus)', '肉食性（鱼类、鱿鱼、章鱼）', '肉食性（魚類、魷魚、章魚）'],
      fact: [
        'In Shark Bay (WA), some dolphins wear marine sponges over their snouts like gloves to protect themselves while foraging on the rocky seafloor.',
        '在西澳鲨鱼湾，有些宽吻海豚学会了把海绵套在嘴尖上当“手套”，防止在礁石海底觅食时划伤自己。',
        '在西澳鯊魚灣，有些寬吻海豚學會了把海綿套在嘴尖上當「手套」，防止在礁石海底覓食時劃傷自己。'
      ]
    },
    mudcrab: {
      wiki: 'Scylla_serrata',
      sci: 'Scylla serrata',
      group: ['Crustacean', '甲壳动物', '甲殼動物'],
      status: ['LC', 'Least Concern', '无危', '無危'],
      size: ['Shell up to 24 cm · 2–3 kg', '甲壳宽达 24 厘米 · 重 2–3 公斤', '甲殼寬達 24 厘米 · 重 2–3 公斤'],
      habitat: ['Mangrove estuaries & mudflats (NT, QLD, NSW, WA)', '红树林河口与泥滩（北领地、昆州、新州、西澳）', '紅樹林河口與泥灘（北領地、昆州、新州、西澳）'],
      diet: ['Omnivore (molluscs, worms, fish)', '杂食性（贝类、蠕虫、小鱼）', '雜食性（貝類、蠕蟲、小魚）'],
      fact: [
        'Its two huge claws have different jobs: one heavy crusher claw for smashing shells, and one sharper cutter claw for tearing food.',
        '巨型泥蟹的一对大钳各有分工：一只厚重用来夹碎贝壳，另一只更锋利用来撕扯食物。',
        '巨型泥蟹的一對大鉗各有分工：一隻厚重用來夾碎貝殼，另一隻更鋒利用來撕扯食物。'
      ]
    },
    octopus: {
      wiki: 'Octopus_tetricus',
      sci: 'Octopus tetricus',
      group: ['Cephalopod', '头足纲软体动物', '頭足綱軟體動物'],
      status: ['LC', 'Least Concern', '无危', '無危'],
      size: ['Arm span up to 1.6 m', '腕展可达 1.6 米', '腕展可達 1.6 米'],
      habitat: ['Rocky reefs & kelp beds (NSW, VIC, TAS, WA)', '新州、维州、塔州与西澳岩礁与海藻林', '新州、維州、塔州與西澳岩礁與海藻林'],
      diet: ['Carnivore (crabs, bivalves, fish)', '肉食性（螃蟹、双壳贝类、鱼类）', '肉食性（螃蟹、雙殼貝類、魚類）'],
      fact: [
        'Scientists discovered "Octlantis" in Jervis Bay (NSW) — an underwater settlement where normally solitary Sydney octopuses live together in dens made of shells.',
        '科学家在新州杰维斯湾发现了被称为“章鱼兰蒂斯”的栖息地，原本独居的悉尼章鱼竟用贝壳筑巢群居在一起。',
        '科學家在新州傑維斯灣發現了被稱為「章魚蘭蒂斯」的棲息地，原本獨居的悉尼章魚竟用貝殼築巢群居在一起。'
      ]
    },
    blueswimmer: {
      wiki: 'Portunus_armatus',
      sci: 'Portunus armatus',
      group: ['Crustacean', '甲壳动物', '甲殼動物'],
      status: ['LC', 'Least Concern', '无危', '無危'],
      size: ['Shell up to 20 cm wide', '甲壳宽达 20 厘米', '甲殼寬達 20 厘米'],
      habitat: ['Sandy bays & seagrass beds around Australia', '澳大利亚沿岸沙质海湾与海草床', '澳大利亞沿岸沙質海灣與海草床'],
      diet: ['Omnivore (bivalves, prawns, algae)', '杂食性（贝类、虾、海藻）', '雜食性（貝類、蝦、海藻）'],
      fact: [
        'Its rear legs are flattened into boat paddles so it can swim swiftly sideways, and it buries itself in sand with only its stalked eyes poking out.',
        '蓝花蟹最后一对步足扁平如船桨，能快速侧泳，平时常把自己埋进沙里只露出两只柄眼。',
        '藍花蟹最後一對步足扁平如船槳，能快速側泳，平時常把自己埋進沙裡只露出兩隻柄眼。'
      ]
    },
    seaturtle: {
      wiki: 'Green_sea_turtle',
      sci: 'Chelonia mydas',
      group: ['Marine Reptile', '海洋爬行动物', '海洋爬行動物'],
      status: ['EN', 'Endangered', '濒危', '瀕危'],
      size: ['1.0–1.2 m shell · 150+ kg', '背甲长 1–1.2 米 · 重超 150 公斤', '背甲長 1–1.2 米 · 重超 150 公斤'],
      habitat: ['Great Barrier Reef & tropical Australian waters', '大堡礁及澳大利亚热带海域', '大堡礁及澳大利亞熱帶海域'],
      diet: ['Herbivore as adults (seagrass & algae)', '成年后为草食性（海草与海藻）', '成年後為草食性（海草與海藻）'],
      fact: [
        'It gets its name not from its shell, but from the greenish colour of its body fat caused by eating seagrass. Females navigate back to the exact beach where they hatched.',
        '绿海龟得名于吃海草导致的绿色脂肪而非龟壳颜色；雌龟成年后会跨越千里精准回到自己出生的海滩产卵。',
        '綠海龜得名於吃海草導致的綠色脂肪而非龜殼顏色；雌龜成年後會跨越千里精準回到自己出生的海灘產卵。'
      ]
    },
    longneck: {
      wiki: 'Eastern_long-necked_turtle',
      sci: 'Chelodina longicollis',
      group: ['Freshwater Reptile', '淡水爬行动物', '淡水爬行動物'],
      status: ['LC', 'Least Concern', '无危', '無危'],
      size: ['Shell up to 25 cm · neck almost as long', '背甲长约 25 厘米 · 脖子几乎等长', '背甲長約 25 厘米 · 脖子幾乎等長'],
      habitat: ['Murray River, billabongs & wetlands (SE Australia)', '墨累河、牛轭湖与湿地（澳洲东南部）', '墨累河、牛軛湖與濕地（澳洲東南部）'],
      diet: ['Carnivore (tadpoles, insects, small fish)', '肉食性（蝌蚪、水生昆虫、小鱼）', '肉食性（蝌蚪、水生昆蟲、小魚）'],
      fact: [
        'Because its neck is too long to pull straight back into its shell, it folds it sideways — and can release a pungent smell if threatened.',
        '由于脖子太长无法直接缩进壳里，长颈龟只能侧着折进壳沿，遇到危险时还会释放刺鼻气味防身。',
        '由於脖子太長無法直接縮進殼裡，長頸龜只能側著折進殼沿，遇到危險時還會釋放刺鼻氣味防身。'
      ]
    },
    blacktoo: {
      wiki: 'Red-tailed_black_cockatoo',
      sci: 'Calyptorhynchus banksii',
      group: ['Parrot', '鹦鹉', '鸚鵡'],
      status: ['LC', 'Least Concern', '无危', '無危'],
      size: ['55–60 cm long · 600–900 g', '体长 55–60 厘米 · 重 600–900 克', '體長 55–60 厘米 · 重 600–900 克'],
      habitat: ['Eucalypt woodlands across Australia', '澳大利亚各地的桉树林地', '澳大利亞各地的桉樹林地'],
      diet: ['Granivore (eucalypt seeds & nuts)', '食籽性（桉树种子与坚果）', '食籽性（桉樹種子與堅果）'],
      fact: [
        'Its powerful beak can crack woody gumnuts that most other birds cannot open, and it holds food almost exclusively with its left foot!',
        '红尾黑凤头鹦鹉强壮的喙能咬开坚硬的桉树果壳，而且它们几乎全是“左撇子”，习惯用左爪抓食物。',
        '紅尾黑鳳頭鸚鵡強壯的喙能咬開堅硬的桉樹果殼，而且牠們幾乎全是「左撇子」，習慣用左爪抓食物。'
      ]
    },
    sulphur: {
      wiki: 'Sulphur-crested_cockatoo',
      sci: 'Cacatua galerita',
      group: ['Parrot', '鹦鹉', '鸚鵡'],
      status: ['LC', 'Least Concern', '无危', '無危'],
      size: ['45–55 cm long · 800 g', '体长 45–55 厘米 · 重约 800 克', '體長 45–55 厘米 · 重約 800 克'],
      habitat: ['Woodlands, parks & suburbs (E & N Australia)', '澳大利亚东部与北部的林地、公园和郊区', '澳大利亞東部與北部的林地、公園和郊區'],
      diet: ['Omnivore (seeds, nuts, berries, roots)', '杂食性（种子、坚果、浆果、根茎）', '雜食性（種子、堅果、漿果、根莖）'],
      fact: [
        'Wild flocks post "sentinels" in high treetops to watch for eagles, and Sydney cockatoos have even taught each other how to flip open wheelie bins!',
        '野外觅食时会派“哨兵”停在高树枝上放哨；悉尼的葵花鹦鹉甚至互相教会了如何掀开垃圾桶盖。',
        '野外覓食時會派「哨兵」停在高樹枝上放哨；悉尼的葵花鸚鵡甚至互相教會了如何掀開垃圾桶蓋。'
      ]
    },
    frilled: {
      wiki: 'Frilled_lizard',
      sci: 'Chlamydosaurus kingii',
      group: ['Agamid Lizard', '鬣蜥科', '鬣蜥科'],
      status: ['LC', 'Least Concern', '无危', '無危'],
      size: ['70–90 cm long · 30 cm frill', '全长 70–90 厘米 · 伞膜宽达 30 厘米', '全長 70–90 厘米 · 傘膜寬達 30 厘米'],
      habitat: ['Tropical savanna woodlands (NT, QLD, WA)', '北领地、昆州与西澳的热带稀树林', '北領地、昆州與西澳的熱帶稀樹林'],
      diet: ['Insectivore (cicadas, beetles, termites)', '食虫性（蝉、甲虫、白蚁）', '食蟲性（蟬、甲蟲、白蟻）'],
      fact: [
        'Its bright neck frill is supported by cartilage rods linked to the jaw — opening its mouth wide automatically pops the frill open like an umbrella.',
        '伞蜥鲜艳的颈膜由与下颌相连的软骨支撑，只要张大嘴巴，伞膜就会像自动雨伞一样弹开。',
        '傘蜥鮮豔的頸膜由與下頜相連的軟骨支撐，只要張大嘴巴，傘膜就會像自動雨傘一樣彈開。'
      ]
    },
    galah: {
      wiki: 'Galah',
      sci: 'Eolophus roseicapilla',
      group: ['Parrot', '鹦鹉', '鸚鵡'],
      status: ['LC', 'Least Concern', '无危', '無危'],
      size: ['35 cm long · 300–400 g', '体长约 35 厘米 · 重 300–400 克', '體長約 35 厘米 · 重 300–400 克'],
      habitat: ['Open plains, parks & suburbs nationwide', '遍布全澳的开阔平原、公园与郊区', '遍布全澳的開闊平原、公園與郊區'],
      diet: ['Granivore (grass seeds & grains)', '食籽性（草籽与谷物）', '食籽性（草籽與穀物）'],
      fact: [
        'Galahs mate for life and love acrobatic play — often hanging upside down from powerlines in the rain just for fun.',
        '粉红凤头鹦鹉奉行一夫一妻制，爱玩特技，下雨时常倒挂在电线上张开翅膀淋雨嬉戏。',
        '粉紅鳳頭鸚鵡奉行一夫一妻制，愛玩特技，下雨時常倒掛在電線上張開翅膀淋雨嬉戲。'
      ]
    },
    bluetongue: {
      wiki: 'Tiliqua_scincoides',
      sci: 'Tiliqua scincoides',
      group: ['Skink Lizard', '石龙子科', '石龍子科'],
      status: ['LC', 'Least Concern', '无危', '無危'],
      size: ['45–60 cm long', '体长 45–60 厘米', '體長 45–60 厘米'],
      habitat: ['Woodlands, grasslands & suburban gardens', '林地、草原与澳洲居民区花园', '林地、草原與澳洲居民區花園'],
      diet: ['Omnivore (snails, berries, flowers)', '杂食性（蜗牛、浆果、花朵）', '雜食性（蝸牛、漿果、花朵）'],
      fact: [
        'Loved by Australian gardeners because they eat garden snails, and their bright cobalt-blue tongue reflects UV light to startle birds of prey.',
        '蓝舌蜥是澳洲花园的“除蜗牛帮手”，它亮蓝色的舌头能反射紫外线，突然张口能把猛禽吓一跳。',
        '藍舌蜥是澳洲花園的「除蝸牛幫手」，牠亮藍色的舌頭能反射紫外線，突然張口能把猛禽嚇一跳。'
      ]
    },
    bearded: {
      wiki: 'Central_bearded_dragon',
      sci: 'Pogona vitticeps',
      group: ['Agamid Lizard', '鬣蜥科', '鬣蜥科'],
      status: ['LC', 'Least Concern', '无危', '無危'],
      size: ['45–60 cm long', '体长 45–60 厘米', '體長 45–60 厘米'],
      habitat: ['Arid woodlands & rocky deserts (Central & SA)', '中澳与南澳的干旱林地与岩石沙漠', '中澳與南澳的乾旱林地與岩石沙漠'],
      diet: ['Omnivore (insects, leaves, flowers)', '杂食性（昆虫、嫩叶、花朵）', '雜食性（昆蟲、嫩葉、花朵）'],
      fact: [
        'Bearded dragons communicate with body language: fast head-bobbing signals dominance, while a slow circular arm wave means "I come in peace!"',
        '鬃狮蜥会用肢体语言交流：快速点头表示宣示主权，而缓慢画圈挥动前爪则是“我不想打架”的友好信号。',
        '鬃獅蜥會用肢體語言交流：快速點頭表示宣示主權，而緩慢畫圈揮動前爪則是「我不想打架」的友好信號。'
      ]
    },
    lorikeet: {
      wiki: 'Rainbow_lorikeet',
      sci: 'Trichoglossus moluccanus',
      group: ['Parrot', '鹦鹉', '鸚鵡'],
      status: ['LC', 'Least Concern', '无危', '無危'],
      size: ['25–30 cm long · 120 g', '体长 25–30 厘米 · 重约 120 克', '體長 25–30 厘米 · 重約 120 克'],
      habitat: ['Coastal forests & city trees (E Australia & Perth)', '澳洲东海岸及珀斯的森林与行道树', '澳洲東海岸及珀斯的森林與行道樹'],
      diet: ['Nectarivore (pollen, nectar & soft fruit)', '食蜜性（花蜜、花粉与软果）', '食蜜性（花蜜、花粉與軟果）'],
      fact: [
        'Its tongue is tipped with microscopic brush-like papillae specially evolved for sweeping nectar and pollen out of eucalyptus blossoms.',
        '彩虹鹦鹉的舌尖长满像小刷子一样的细密乳突，专为舔食桉树花朵里的花蜜和花粉而演化。',
        '彩虹鸚鵡的舌尖長滿像小刷子一樣的細密乳突，專為舔食桉樹花朵裡的花蜜和花粉而演化。'
      ]
    },
    thorny: {
      wiki: 'Thorny_devil',
      sci: 'Moloch horridus',
      group: ['Desert Lizard', '沙漠蜥蜴', '沙漠蜥蜴'],
      status: ['LC', 'Least Concern', '无危', '無危'],
      size: ['15–20 cm long · 40–90 g', '体长 15–20 厘米 · 重 40–90 克', '體長 15–20 厘米 · 重 40–90 克'],
      habitat: ['Sandy spinifex deserts (WA, NT, SA)', '西澳、北领地与南澳的沙漠沙地', '西澳、北領地與南澳的沙漠沙地'],
      diet: ['Strict myrmecophage (up to 1,000 ants/meal)', '专食蚂蚁（一顿能吃上千只）', '專食螞蟻（一頓能吃上千隻）'],
      fact: [
        'It drinks through its skin! Tiny channels between its scales wick morning dew or damp sand water by capillary action straight to the corners of its mouth.',
        '魔蜥能用“皮肤喝水”：鳞片间细微的毛细沟槽能把晨露或湿沙里的水分一路导流进嘴角。',
        '魔蜥能用「皮膚喝水」：鱗片間細微的毛細溝槽能把晨露或濕沙裡的水分一路導流進嘴角。'
      ]
    },
    budgie: {
      wiki: 'Budgerigar',
      sci: 'Melopsittacus undulatus',
      group: ['Parrot', '鹦鹉', '鸚鵡'],
      status: ['LC', 'Least Concern', '无危', '無危'],
      size: ['18 cm long · 30–40 g', '体长约 18 厘米 · 重 30–40 克', '體長約 18 厘米 · 重 30–40 克'],
      habitat: ['Arid inland grasslands across Australia', '澳大利亚内陆干旱草原', '澳大利亞內陸乾旱草原'],
      diet: ['Granivore (spinifex & grass seeds)', '食籽性（三齿稃草籽）', '食籽性（三齒稃草籽）'],
      fact: [
        'Wild Australian budgies are always bright green and yellow for camouflage in grass, and after desert rains they gather in shimmering flocks of tens of thousands.',
        '野生虎皮鹦鹉清一色是利于藏身草丛的黄绿色；沙漠降雨后，数万只野生虎皮鹦鹉会汇聚成遮天蔽日的鸟群。',
        '野生虎皮鸚鵡清一色是利於藏身草叢的黃綠色；沙漠降雨後，數萬隻野生虎皮鸚鵡會匯聚成遮天蔽日的鳥群。'
      ]
    },
    whale: {
      wiki: 'Humpback_whale',
      sci: 'Megaptera novaeangliae',
      group: ['Baleen Whale', '须鲸', '鬚鯨'],
      status: ['LC', 'Least Concern', '无危', '無危'],
      size: ['13–16 m long · 30–40 tonnes', '体长 13–16 米 · 重 30–40 吨', '體長 13–16 米 · 重 30–40 噸'],
      habitat: ['East & West Australian coastal migration highways', '澳大利亚东、西海岸迁徙通道', '澳大利亞東、西海岸遷徙通道'],
      diet: ['Filter feeder (Antarctic krill & small fish)', '滤食性（南极磷虾与小鱼群）', '濾食性（南極磷蝦與小魚群）'],
      fact: [
        'Every winter, humpbacks migrate up to 10,000 km from Antarctica to warm Australian waters — and males compose complex songs that evolve like pop hits across the ocean.',
        '每年冬天座头鲸会从南极游上万公里来到温暖的澳洲海域，雄鲸唱出的复杂歌声还会像流行金曲一样在海洋中传唱演变。',
        '每年冬天座頭鯨會從南極游上萬公里來到溫暖的澳洲海域，雄鯨唱出的複雜歌聲還會像流行金曲一樣在海洋中傳唱演變。'
      ]
    },
    lobster: {
      wiki: 'Jasus_edwardsii',
      sci: 'Jasus edwardsii',
      group: ['Spiny Crustacean', '多刺甲壳动物', '多刺甲殼動物'],
      status: ['LC', 'Least Concern', '无危', '無危'],
      size: ['Up to 60 cm long · 3–5 kg', '体长可达 60 厘米 · 重 3–5 公斤', '體長可達 60 厘米 · 重 3–5 公斤'],
      habitat: ['Cool rocky reefs (SA, TAS, VIC, WA, NSW)', '南澳、塔州、维州与西澳冷水岩礁', '南澳、塔州、維州與西澳冷水岩礁'],
      diet: ['Omnivore (sea urchins, mussels, crabs)', '杂食性（海胆、贻贝、螃蟹）', '雜食性（海膽、貽貝、螃蟹）'],
      fact: [
        'Unlike northern clawed lobsters, southern rock lobsters have no big pincers — instead they rub their long antennae against their heads to make a raspy warning sound.',
        '和北半球的螯龙虾不同，南澳岩龙虾没有大钳子，遇险时会摩擦长触角发出刺耳的摩擦声来吓退天敌。',
        '和北半球的螯龍蝦不同，南澳岩龍蝦沒有大鉗子，遇險時會摩擦長觸角發出刺耳的摩擦聲來嚇退天敵。'
      ]
    },
    magpie: {
      wiki: 'Australian_magpie',
      sci: 'Gymnorhina tibicen',
      group: ['Songbird', '鸣禽', '鳴禽'],
      status: ['LC', 'Least Concern', '无危', '無危'],
      size: ['37–43 cm long · 300 g', '体长 37–43 厘米 · 重约 300 克', '體長 37–43 厘米 · 重約 300 克'],
      habitat: ['Parks, ovals & suburbs across Australia', '遍布全澳的公园、球场与社区', '遍布全澳的公園、球場與社區'],
      diet: ['Omnivore (worms, beetles, spiders)', '杂食性（蚯蚓、甲虫、蜘蛛）', '雜食性（蚯蚓、甲蟲、蜘蛛）'],
      fact: [
        'Australian magpies can recognize up to 100 different human faces and remember friends (and foes!) for years — only about 10% of males ever swoop in spring.',
        '澳洲喜鹊能记住多达 100 张不同的人脸并保持多年记忆；其实只有约一成的雄鸟会在春天护巢俯冲。',
        '澳洲喜鵲能記住多達 100 張不同的人臉並保持多年記憶；其實只有約一成的雄鳥會在春天護巢俯衝。'
      ]
    },
    kookaburra: {
      wiki: 'Laughing_kookaburra',
      sci: 'Dacelo novaeguineae',
      group: ['Kingfisher', '翠鸟科', '翠鳥科'],
      status: ['LC', 'Least Concern', '无危', '無危'],
      size: ['40–45 cm long · 350 g', '体长 40–45 厘米 · 重约 350 克', '體長 40–45 厘米 · 重約 350 克'],
      habitat: ['Eucalypt forests & parks (Eastern & SW Australia)', '澳洲东部与西南部的桉树林与公园', '澳洲東部與西南部的桉樹林與公園'],
      diet: ['Carnivore (lizards, snakes, mice, insects)', '肉食性（蜥蜴、小蛇、老鼠、昆虫）', '肉食性（蜥蜴、小蛇、老鼠、昆蟲）'],
      fact: [
        'Its famous dawn and dusk "laughter" is actually a family territorial chorus telling neighbouring kookaburras to keep out of their patch.',
        '笑翠鸟清晨和黄昏标志性的“大笑声”，其实是全家合唱的领地宣言，用来警告邻居别越界。',
        '笑翠鳥清晨和黃昏標誌性的「大笑聲」，其實是全家合唱的領地宣言，用來警告鄰居別越界。'
      ]
    },
    ibis: {
      wiki: 'Australian_white_ibis',
      sci: 'Threskiornis molucca',
      group: ['Wading Bird', '涉禽', '涉禽'],
      status: ['LC', 'Least Concern', '无危', '無危'],
      size: ['65–75 cm tall · 1.5–2.5 kg', '高 65–75 厘米 · 重 1.5–2.5 公斤', '高 65–75 厘米 · 重 1.5–2.5 公斤'],
      habitat: ['Wetlands, city parks & coastal suburbs', '湿地、城市公园与沿海城区', '濕地、城市公園與沿海城區'],
      diet: ['Omnivore (crayfish, insects & city scraps)', '杂食性（小龙虾、昆虫及城市残食）', '雜食性（小龍蝦、昆蟲及城市殘食）'],
      fact: [
        'Drought in inland wetlands drove ibises into Australian cities, where their long tweezers-like bills made them clever urban survivors — and they can even safely wash toxic cane toads before eating them!',
        '内陆湿地干旱促使澳洲白鹮迁入城市；它们长镊子般的鸟喙不仅能翻垃圾桶，甚至学会了把有毒的甘蔗蟾蜍洗去毒液再吃。',
        '內陸濕地乾旱促使澳洲白䴉遷入城市；牠們長鑷子般的鳥喙不僅能翻垃圾桶，甚至學會了把有毒的甘蔗蟾蜍洗去毒液再吃。'
      ]
    }
  };

  function getLangIdx() {
    const l = (document.documentElement.lang || 'en').toLowerCase();
    if (l.startsWith('zh-tw') || l.startsWith('zh-hk') || l.startsWith('zh-hant')) return 2;
    if (l.startsWith('zh')) return 1;
    return 0;
  }

  function t(arr) {
    return arr[getLangIdx()] || arr[0];
  }

  function statusColor(code) {
    if (code === 'CR') return '#dc2626';
    if (code === 'EN') return '#ea580c';
    if (code === 'VU') return '#d97706';
    if (code === 'NT') return '#ca8a04';
    return '#15803d';
  }

  function savePhotoCache() {
    try { localStorage.setItem(PHOTO_CACHE_KEY, JSON.stringify(photoCache)); } catch (_) {}
  }

  // Batch-fetch official Wikimedia thumbnail + original URLs via MediaWiki Action API (only 2 lightweight requests for all 41 species)
  function ensureAllPhotoUrls() {
    const missing = Object.keys(FIELD_GUIDE).filter((sp) => !photoCache[sp] || !photoCache[sp].thumb);
    if (!missing.length) return Promise.resolve(photoCache);
    if (batchPromise) return batchPromise;

    const chunks = [];
    for (let i = 0; i < missing.length; i += 21) chunks.push(missing.slice(i, i + 21));

    const fetchChunk = (spList) => {
      const titleToSp = new Map();
      const titles = spList.map((sp) => {
        const title = FIELD_GUIDE[sp].wiki.replace(/_/g, ' ');
        titleToSp.set(title.toLowerCase(), sp);
        return FIELD_GUIDE[sp].wiki;
      });
      const api =
        'https://en.wikipedia.org/w/api.php?action=query&redirects=1&prop=pageimages&piprop=thumbnail|original&pithumbsize=500&format=json&origin=*&titles=' +
        encodeURIComponent(titles.join('|'));

      return fetch(api)
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (!data || !data.query || !data.query.pages) return;
          const redirectMap = new Map();
          if (data.query.normalized) {
            data.query.normalized.forEach((n) => redirectMap.set(n.to.toLowerCase(), n.from.replace(/_/g, ' ').toLowerCase()));
          }
          if (data.query.redirects) {
            data.query.redirects.forEach((r) => {
              const orig = redirectMap.get(r.from.toLowerCase()) || r.from.toLowerCase();
              redirectMap.set(r.to.toLowerCase(), orig);
            });
          }
          Object.values(data.query.pages).forEach((page) => {
            if (!page || !page.title) return;
            const key = page.title.toLowerCase();
            const sp = titleToSp.get(key) || titleToSp.get(redirectMap.get(key) || '');
            if (!sp) return;
            const thumb = (page.thumbnail && page.thumbnail.source) || null;
            const orig = (page.original && page.original.source) || null;
            if (thumb || orig) {
              photoCache[sp] = { thumb: thumb || orig, orig: orig || thumb };
            }
          });
          savePhotoCache();
        })
        .catch(() => {});
    };

    batchPromise = Promise.all(chunks.map(fetchChunk))
      .then(() => photoCache)
      .finally(() => { batchPromise = null; });
    return batchPromise;
  }

  // Mount a real <img> element over any portrait canvas — zero CORS issues, crisp Retina quality, smooth fade-in
  function attachRealPhoto(cv, sp) {
    if (!cv || !cv.parentElement) return;
    cv.__animalSp = sp;
    const parent = cv.parentElement;
    if (getComputedStyle(parent).position === 'static') {
      parent.style.position = 'relative';
    }

    let img = cv.__photoImg;
    if (!img || img.parentElement !== parent) {
      img = document.createElement('img');
      img.className = 'v50-wildlife-photo';
      img.alt = (typeof ANIMALS !== 'undefined' && ANIMALS[sp]) ? ANIMALS[sp].name : sp;
      img.decoding = 'async';
      img.loading = 'eager';
      img.referrerPolicy = 'no-referrer';
      img.style.cssText =
        'position:absolute;top:0;left:0;width:100%;height:100%;object-fit:cover;object-position:center 30%;pointer-events:none;opacity:0;transition:opacity .25s ease;z-index:1;border-radius:inherit';
      cv.insertAdjacentElement('afterend', img);
      cv.__photoImg = img;
    }

    img.style.opacity = '0';
    img.__sp = sp;
    img.alt = (typeof ANIMALS !== 'undefined' && ANIMALS[sp]) ? ANIMALS[sp].name : sp;

    const applyEntry = (entry) => {
      if (!entry || cv.__animalSp !== sp || img.__sp !== sp) return;
      let triedOrig = false;
      img.onload = () => {
        if (img.__sp === sp) img.style.opacity = '1';
      };
      img.onerror = () => {
        if (!triedOrig && entry.orig && entry.orig !== entry.thumb) {
          triedOrig = true;
          img.src = entry.orig;
        }
      };
      // Set src (if already loaded in browser cache, fade in immediately)
      if (img.src === entry.thumb && img.complete && img.naturalWidth > 0) {
        img.style.opacity = '1';
      } else {
        img.src = entry.thumb;
      }
    };

    if (photoCache[sp] && photoCache[sp].thumb) {
      applyEntry(photoCache[sp]);
    } else {
      ensureAllPhotoUrls().then(() => {
        if (photoCache[sp]) applyEntry(photoCache[sp]);
      });
    }
  }

  function speakAnimal(sp) {
    if (!('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const li = getLangIdx();
      const fg = FIELD_GUIDE[sp];
      const enName = (typeof ANIMALS !== 'undefined' && ANIMALS[sp]) ? ANIMALS[sp].name : sp;
      const zhName = (typeof tr === 'function' && li > 0) ? tr(enName) : enName;
      const text = li === 0
        ? `${enName}. ${fg ? fg.fact[0] : ''}`
        : `${zhName}，英文 ${enName}。${fg ? fg.fact[li] : ''}`;
      const u = new SpeechSynthesisUtterance(text);
      u.lang = li === 0 ? 'en-AU' : (li === 2 ? 'zh-TW' : 'zh-CN');
      u.rate = 0.96;
      window.speechSynthesis.speak(u);
    } catch (_) {}
  }

  function buildMetaGridHtml(sp) {
    const fg = FIELD_GUIDE[sp];
    if (!fg) return '';
    const li = getLangIdx();
    const labels = [
      ['Class', '类别', '類別'],
      ['Size', '体型', '體型'],
      ['Habitat', '栖息地', '棲息地'],
      ['Diet', '食性', '食性'],
      ['Did You Know?', '趣味科普', '趣味科普']
    ];
    const sc = statusColor(fg.status[0]);
    const stText = li === 0 ? fg.status[1] : (li === 2 ? fg.status[3] : fg.status[2]);
    return `
      <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:6px;margin:2px 0 10px">
        <span style="font-style:italic;font-size:12px;color:#d6aa6e">${fg.sci}</span>
        <span style="font-size:10px;font-weight:800;padding:2px 8px;border-radius:999px;background:rgba(214,170,110,0.18);border:1px solid rgba(214,170,110,0.4);color:#fde68a">${t(fg.group)}</span>
        <span style="font-size:10px;font-weight:800;padding:2px 8px;border-radius:999px;background:${sc};color:#fff">${stText}</span>
      </div>
      <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;margin-bottom:10px;text-align:left">
        <div style="background:rgba(255,255,255,0.05);border:1px solid rgba(214,170,110,0.18);border-radius:10px;padding:7px 10px">
          <div style="font-size:10px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#d6aa6e">${labels[1][li]}</div>
          <div style="font-size:12.5px;color:#f5ead8;margin-top:2px;line-height:1.35">${t(fg.size)}</div>
        </div>
        <div style="background:rgba(255,255,255,0.05);border:1px solid rgba(214,170,110,0.18);border-radius:10px;padding:7px 10px">
          <div style="font-size:10px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#d6aa6e">${labels[3][li]}</div>
          <div style="font-size:12.5px;color:#f5ead8;margin-top:2px;line-height:1.35">${t(fg.diet)}</div>
        </div>
        <div style="grid-column:1 / -1;background:rgba(255,255,255,0.05);border:1px solid rgba(214,170,110,0.18);border-radius:10px;padding:7px 10px">
          <div style="font-size:10px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#d6aa6e">${labels[2][li]}</div>
          <div style="font-size:12.5px;color:#f5ead8;margin-top:2px;line-height:1.35">${t(fg.habitat)}</div>
        </div>
      </div>
      <div style="background:linear-gradient(135deg,rgba(217,119,6,0.16),rgba(37,99,235,0.1));border-left:3px solid #f59e0b;border-radius:0 10px 10px 0;padding:9px 12px;text-align:left">
        <div style="font-size:10px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:#fbbf24;margin-bottom:3px">💡 ${labels[4][li]}</div>
        <div style="font-size:13.5px;line-height:1.5;color:#fff7ed">${t(fg.fact)}</div>
      </div>
    `;
  }

  function installOverrides() {
    if (typeof window.paintPortrait !== 'function') return;

    // Warm all 41 photo URLs in 2 fast batched API requests on startup
    ensureAllPhotoUrls();

    // 1. Upgrade paintPortrait globally (Collection Grid, Detail Card, Encyclopedia, Quiz & Finale)
    const origPaintPortrait = window.paintPortrait;
    window.paintPortrait = function (cv, sp) {
      try { origPaintPortrait(cv, sp); } catch (_) {}
      attachRealPhoto(cv, sp);
    };

    // 2. Upgrade openAnimalCard with real photo + educational field guide + read-aloud
    window.openAnimalCard = function (sp) {
      const old = document.getElementById('animal-card');
      if (old) old.remove();
      const li = getLangIdx();
      const enName = (typeof ANIMALS !== 'undefined' && ANIMALS[sp]) ? ANIMALS[sp].name : sp;
      const displayName = (typeof tr === 'function' && li > 0) ? `${tr(enName)} · ${enName}` : enName;
      const closeTxt = ['Close', '关闭', '關閉'][li];
      const speakTxt = ['🔊 Listen', '🔊 语音朗读', '🔊 語音朗讀'][li];

      const ov = document.createElement('div');
      ov.id = 'animal-card';
      ov.style.cssText = 'position:fixed;inset:0;z-index:96;display:flex;align-items:center;justify-content:center;padding:max(12px,env(safe-area-inset-top)) max(12px,env(safe-area-inset-right)) max(12px,env(safe-area-inset-bottom)) max(12px,env(safe-area-inset-left));background:rgba(8,5,3,0.86);backdrop-filter:blur(6px);overflow-y:auto;touch-action:pan-y';
      ov.innerHTML = `
        <div style="width:min(680px,100%);max-height:92dvh;overflow-y:auto;background:linear-gradient(180deg,#23170d,#150e08);border:1px solid rgba(214,170,110,0.45);border-radius:18px;box-shadow:0 24px 64px rgba(0,0,0,0.75)">
          <div style="position:relative;background:#0e0905;overflow:hidden;aspect-ratio:16/9;max-height:42dvh;width:100%">
            <canvas width="680" height="382" style="display:block;width:100%;height:100%"></canvas>
            <button id="ac-speak" type="button" style="position:absolute;left:12px;bottom:12px;z-index:3;padding:6px 12px;border-radius:999px;border:1px solid rgba(253,230,138,0.5);background:rgba(18,12,7,0.78);color:#fde68a;font:700 12px Inter,system-ui,sans-serif;cursor:pointer">${speakTxt}</button>
            <button id="ac-close" type="button" style="position:absolute;right:12px;top:12px;z-index:3;padding:6px 12px;border-radius:999px;border:1px solid rgba(255,255,255,0.35);background:rgba(18,12,7,0.78);color:#fff;font:700 12px Inter,system-ui,sans-serif;cursor:pointer">${closeTxt} ✕</button>
          </div>
          <div style="padding:14px 18px 18px;text-align:center">
            <div style="font-family:'Rubik Dirt',Impact,sans-serif;font-size:clamp(22px,4vw,30px);color:#fde68a;line-height:1.15">${displayName}</div>
            ${buildMetaGridHtml(sp)}
          </div>
        </div>
      `;
      document.body.appendChild(ov);
      window.paintPortrait(ov.querySelector('canvas'), sp);

      const close = () => {
        if ('speechSynthesis' in window) window.speechSynthesis.cancel();
        ov.remove();
      };
      ov.querySelector('#ac-close').onclick = close;
      ov.querySelector('#ac-speak').onclick = (e) => { e.stopPropagation(); speakAnimal(sp); };
      ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
      if (typeof playSound === 'function') playSound('click');
    };

    // 3. Upgrade openEncyclopedia with real photos, field-guide cards, swipe navigation & audio narration
    function openUpgradedEncyclopedia() {
      const existing = document.getElementById('finale-overlay');
      if (existing) existing.remove();
      const list = (typeof allSpecies === 'function') ? allSpecies() : Object.keys(FIELD_GUIDE);
      const li = getLangIdx();
      const seenSet = (typeof everCollected !== 'undefined') ? everCollected : new Set();

      const ov = document.createElement('div');
      ov.id = 'finale-overlay';
      ov.style.cssText = 'position:fixed;inset:0;z-index:95;display:flex;flex-direction:column;align-items:center;justify-content:safe center;gap:10px;padding:max(12px,env(safe-area-inset-top)) max(14px,env(safe-area-inset-right)) max(14px,env(safe-area-inset-bottom)) max(14px,env(safe-area-inset-left));background:radial-gradient(ellipse at 50% 25%, #2a1c10, #0b0705 78%);color:#f5ead8;font-family:Inter,system-ui,sans-serif;overflow-y:auto;touch-action:pan-y';

      const titleTxt = ['Australian Wildlife Field Guide', '澳大利亚野生动物图鉴', '澳大利亞野生動物圖鑑'][li];
      const subTxt = [
        `${list.length} real Australian species · ${list.filter((s) => seenSet.has(s)).length} discovered`,
        `收录 ${list.length} 种澳大利亚真实动物 · 已发现 ${list.filter((s) => seenSet.has(s)).length} 种`,
        `收錄 ${list.length} 種澳大利亞真實動物 · 已發現 ${list.filter((s) => seenSet.has(s)).length} 種`
      ][li];
      const prevTxt = ['◀ Prev', '◀ 上一个', '◀ 上一個'][li];
      const nextTxt = ['Next ▶', '下一个 ▶', '下一個 ▶'][li];
      const backTxt = ['Back', '返回', '返回'][li];
      const speakTxt = ['🔊 Listen', '🔊 朗读', '🔊 朗讀'][li];

      ov.innerHTML = `
        <div style="text-align:center">
          <div style="font-family:'Rubik Dirt',Impact,sans-serif;font-size:clamp(22px,4vw,34px);color:#fde68a;line-height:1.1">${titleTxt}</div>
          <div style="font-size:12px;letter-spacing:.08em;color:#d6aa6e;margin-top:3px">${subTxt}</div>
        </div>
        <div id="enc-card" style="width:min(700px,100%);background:linear-gradient(180deg,#23170d,#150e08);border:1px solid rgba(214,170,110,0.42);border-radius:16px;overflow:hidden;box-shadow:0 20px 60px rgba(0,0,0,0.7)">
          <div style="position:relative;background:#0e0905;overflow:hidden;aspect-ratio:16/9;max-height:40dvh;width:100%">
            <canvas id="enc-photo" width="700" height="394" style="display:block;width:100%;height:100%"></canvas>
            <span id="enc-badge" style="position:absolute;left:12px;top:12px;z-index:3;font-size:10px;font-weight:800;padding:3px 9px;border-radius:999px;background:#16a34a;color:#fff;display:none"></span>
            <button id="enc-speak" type="button" style="position:absolute;left:12px;bottom:12px;z-index:3;padding:6px 12px;border-radius:999px;border:1px solid rgba(253,230,138,0.5);background:rgba(18,12,7,0.78);color:#fde68a;font:700 12px Inter,system-ui,sans-serif;cursor:pointer">${speakTxt}</button>
          </div>
          <div style="padding:12px 16px 14px;text-align:center">
            <div id="enc-name" style="font-family:'Rubik Dirt',Impact,sans-serif;font-size:clamp(20px,3.6vw,28px);color:#fde68a;line-height:1.15"></div>
            <div id="enc-meta"></div>
          </div>
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;justify-content:center">
          <button id="enc-prev" type="button" style="padding:8px 16px;border-radius:999px;border:1px solid #d6aa6e;background:rgba(26,17,10,0.8);color:#f5ead8;font-weight:700;cursor:pointer">${prevTxt}</button>
          <span id="enc-count" style="min-width:64px;text-align:center;font-weight:700;font-variant-numeric:tabular-nums"></span>
          <button id="enc-next" type="button" style="padding:8px 16px;border-radius:999px;border:1px solid #d6aa6e;background:rgba(26,17,10,0.8);color:#f5ead8;font-weight:700;cursor:pointer">${nextTxt}</button>
          <button id="enc-close" type="button" style="padding:8px 20px;border-radius:999px;border:0;background:#2563eb;color:#fff;font-weight:700;cursor:pointer">${backTxt}</button>
        </div>
      `;
      document.body.appendChild(ov);

      let i = 0;
      const show = () => {
        const sp = list[i];
        const curLi = getLangIdx();
        const enName = (typeof ANIMALS !== 'undefined' && ANIMALS[sp]) ? ANIMALS[sp].name : sp;
        const displayName = (typeof tr === 'function' && curLi > 0) ? `${tr(enName)} · ${enName}` : enName;

        ov.querySelector('#enc-name').textContent = displayName;
        ov.querySelector('#enc-meta').innerHTML = buildMetaGridHtml(sp);
        ov.querySelector('#enc-count').textContent = `${i + 1} / ${list.length}`;

        const badge = ov.querySelector('#enc-badge');
        const collected = seenSet.has(sp);
        badge.textContent = ['COLLECTED', '已收集', '已收集'][curLi];
        badge.style.display = collected ? 'inline-block' : 'none';

        window.paintPortrait(ov.querySelector('#enc-photo'), sp);
      };

      const prev = () => { i = (i - 1 + list.length) % list.length; show(); };
      const next = () => { i = (i + 1) % list.length; show(); };
      const close = () => {
        if ('speechSynthesis' in window) window.speechSynthesis.cancel();
        document.removeEventListener('keydown', onKey);
        ov.remove();
      };
      const onKey = (e) => {
        if (e.key === 'ArrowLeft') prev();
        else if (e.key === 'ArrowRight') next();
        else if (e.key === 'Escape') close();
      };
      document.addEventListener('keydown', onKey);

      let touchX = 0;
      const card = ov.querySelector('#enc-card');
      card.addEventListener('touchstart', (e) => { touchX = e.changedTouches[0].clientX; }, { passive: true });
      card.addEventListener('touchend', (e) => {
        const dx = e.changedTouches[0].clientX - touchX;
        if (Math.abs(dx) > 45) (dx > 0 ? prev : next)();
      }, { passive: true });

      ov.querySelector('#enc-prev').onclick = prev;
      ov.querySelector('#enc-next').onclick = next;
      ov.querySelector('#enc-speak').onclick = () => speakAnimal(list[i]);
      ov.querySelector('#enc-close').onclick = close;
      show();
    }

    window.openEncyclopedia = openUpgradedEncyclopedia;
    const encBtn = document.getElementById('encyclopedia-btn');
    if (encBtn) {
      encBtn.addEventListener('click', (e) => {
        e.stopImmediatePropagation();
        e.preventDefault();
        openUpgradedEncyclopedia();
      }, true);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', installOverrides);
  } else {
    installOverrides();
  }
})();
