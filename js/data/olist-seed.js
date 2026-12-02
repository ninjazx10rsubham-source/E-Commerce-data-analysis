/**
 * Olist Brazilian E-Commerce Sample Dataset Generator (Deterministic)
 * Mirrors all 9 relational tables from the Kaggle Olist Brazilian E-Commerce Public Dataset.
 * Preserves authentic column names (including Olist's original `product_name_lenght` spelling)
 * while enriching products with storefront-friendly metadata for FSD shopping.
 */

window.OlistSeed = (function () {
  // Deterministic PRNG (Mulberry32) so dataset is reproducible across resets
  function createRng(seed) {
    let a = seed >>> 0;
    return function () {
      let t = (a += 0x6d2b79f5);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function pad(num, size) {
    let s = String(num);
    while (s.length < size) s = '0' + s;
    return s;
  }

  function hexId(prefix, index) {
    const hash = ((index * 2654435761) >>> 0).toString(16).padStart(8, '0');
    return `${prefix}_${pad(index, 4)}_${hash}`;
  }

  function formatTimestamp(date) {
    const y = date.getUTCFullYear();
    const m = pad(date.getUTCMonth() + 1, 2);
    const d = pad(date.getUTCDate(), 2);
    const hh = pad(date.getUTCHours(), 2);
    const mm = pad(date.getUTCMinutes(), 2);
    const ss = pad(date.getUTCSeconds(), 2);
    return `${y}-${m}-${d} ${hh}:${mm}:${ss}`;
  }

  function generate() {
    const rand = createRng(20260401);
    const pick = (arr) => arr[Math.floor(rand() * arr.length)];

    // 1. Product Category Name Translation (14 core Olist categories)
    const product_category_translation = [
      { product_category_name: 'cama_mesa_banho', product_category_name_english: 'bed_bath_table' },
      { product_category_name: 'beleza_saude', product_category_name_english: 'health_beauty' },
      { product_category_name: 'esporte_lazer', product_category_name_english: 'sports_leisure' },
      { product_category_name: 'informatica_acessorios', product_category_name_english: 'computers_accessories' },
      { product_category_name: 'moveis_decoracao', product_category_name_english: 'furniture_decor' },
      { product_category_name: 'utilidades_domesticas', product_category_name_english: 'housewares' },
      { product_category_name: 'relogios_presentes', product_category_name_english: 'watches_gifts' },
      { product_category_name: 'telefonia', product_category_name_english: 'telephony' },
      { product_category_name: 'automotivo', product_category_name_english: 'auto' },
      { product_category_name: 'brinquedos', product_category_name_english: 'toys' },
      { product_category_name: 'cool_stuff', product_category_name_english: 'cool_stuff' },
      { product_category_name: 'eletronicos', product_category_name_english: 'electronics' },
      { product_category_name: 'perfumaria', product_category_name_english: 'perfumery' },
      { product_category_name: 'livros_interesse_geral', product_category_name_english: 'books_general_interest' }
    ];

    // 2. Brazilian Cities + Geolocation coordinates
    const brazilLocations = [
      { zip: '01310', city: 'sao paulo', state: 'SP', lat: -23.5614, lng: -46.6559, weight: 28 },
      { zip: '04547', city: 'sao paulo', state: 'SP', lat: -23.5969, lng: -46.6852, weight: 14 },
      { zip: '13015', city: 'campinas', state: 'SP', lat: -22.9056, lng: -47.0608, weight: 8 },
      { zip: '20040', city: 'rio de janeiro', state: 'RJ', lat: -22.9068, lng: -43.1729, weight: 18 },
      { zip: '24020', city: 'niteroi', state: 'RJ', lat: -22.8832, lng: -43.1034, weight: 5 },
      { zip: '30130', city: 'belo horizonte', state: 'MG', lat: -19.9167, lng: -43.9345, weight: 14 },
      { zip: '38400', city: 'uberlandia', state: 'MG', lat: -18.9186, lng: -48.2772, weight: 4 },
      { zip: '90010', city: 'porto alegre', state: 'RS', lat: -30.0346, lng: -51.2177, weight: 10 },
      { zip: '80010', city: 'curitiba', state: 'PR', lat: -25.4284, lng: -49.2733, weight: 10 },
      { zip: '88010', city: 'florianopolis', state: 'SC', lat: -27.5954, lng: -48.5480, weight: 7 },
      { zip: '40020', city: 'salvador', state: 'BA', lat: -12.9714, lng: -38.5014, weight: 8 },
      { zip: '70040', city: 'brasilia', state: 'DF', lat: -15.7942, lng: -47.8822, weight: 8 },
      { zip: '50010', city: 'recife', state: 'PE', lat: -8.0476, lng: -34.8770, weight: 6 },
      { zip: '60025', city: 'fortaleza', state: 'CE', lat: -3.7319, lng: -38.5267, weight: 6 },
      { zip: '74003', city: 'goiania', state: 'GO', lat: -16.6869, lng: -49.2648, weight: 5 },
      { zip: '29010', city: 'vitoria', state: 'ES', lat: -20.3155, lng: -40.3128, weight: 4 },
      { zip: '66010', city: 'belem', state: 'PA', lat: -1.4558, lng: -48.4902, weight: 3 },
      { zip: '78005', city: 'cuiaba', state: 'MT', lat: -15.6014, lng: -56.0979, weight: 3 },
      { zip: '79002', city: 'campo grande', state: 'MS', lat: -20.4697, lng: -54.6201, weight: 3 },
      { zip: '69005', city: 'manaus', state: 'AM', lat: -3.1190, lng: -60.0217, weight: 3 }
    ];

    const weightedLocations = [];
    brazilLocations.forEach((loc) => {
      for (let i = 0; i < loc.weight; i++) weightedLocations.push(loc);
    });

    const geolocation = brazilLocations.map((loc) => ({
      geolocation_zip_code_prefix: loc.zip,
      geolocation_lat: loc.lat,
      geolocation_lng: loc.lng,
      geolocation_city: loc.city,
      geolocation_state: loc.state
    }));

    // 3. Sellers (18 realistic Brazilian marketplace sellers)
    const sellerProfiles = [
      { city: 'sao paulo', state: 'SP', zip: '01310', name: 'Paulista Tech & Home' },
      { city: 'sao paulo', state: 'SP', zip: '04547', name: 'Vila Olimpia Imports' },
      { city: 'campinas', state: 'SP', zip: '13015', name: 'Campinas Eletro' },
      { city: 'rio de janeiro', state: 'RJ', zip: '20040', name: 'Carioca Lifestyle' },
      { city: 'niteroi', state: 'RJ', zip: '24020', name: 'Baia Sports' },
      { city: 'belo horizonte', state: 'MG', zip: '30130', name: 'Minas Casa & Decor' },
      { city: 'curitiba', state: 'PR', zip: '80010', name: 'Parana Ofertas' },
      { city: 'porto alegre', state: 'RS', zip: '90010', name: 'Gaucho Market' },
      { city: 'florianopolis', state: 'SC', zip: '88010', name: 'Ilha Beleza' },
      { city: 'salvador', state: 'BA', zip: '40020', name: 'Bahia Essencias' },
      { city: 'brasilia', state: 'DF', zip: '70040', name: 'Planalto Books' },
      { city: 'recife', state: 'PE', zip: '50010', name: 'Nordeste Auto' },
      { city: 'goiania', state: 'GO', zip: '74003', name: 'Cerrado Utilidades' },
      { city: 'uberlandia', state: 'MG', zip: '38400', name: 'Triangulo Tech' },
      { city: 'fortaleza', state: 'CE', zip: '60025', name: 'Sol Kids & Toys' },
      { city: 'vitoria', state: 'ES', zip: '29010', name: 'Vitoria Relogios' }
    ];

    const sellers = sellerProfiles.map((s, idx) => ({
      seller_id: hexId('sel', idx + 1),
      seller_zip_code_prefix: s.zip,
      seller_city: s.city,
      seller_state: s.state,
      seller_name: s.name
    }));

    // 4. Customers (72 unique customers across Brazil)
    const firstNames = ['Lucas', 'Mariana', 'Gabriel', 'Ana', 'Rafael', 'Juliana', 'Mateus', 'Camila', 'Bruno', 'Beatriz', 'Felipe', 'Larissa', 'Thiago', 'Fernanda', 'Gustavo', 'Patricia', 'Rodrigo', 'Amanda'];
    const lastNames = ['Silva', 'Santos', 'Oliveira', 'Souza', 'Rodrigues', 'Ferreira', 'Alves', 'Pereira', 'Lima', 'Gomes', 'Costa', 'Ribeiro', 'Martins', 'Carvalho'];

    const customers = [];
    for (let i = 0; i < 72; i++) {
      const loc = pick(weightedLocations);
      const uniqueIdx = i < 58 ? i + 1 : Math.floor(rand() * 20) + 1; // some repeat buyers
      customers.push({
        customer_id: hexId('cust', i + 1),
        customer_unique_id: hexId('uniq', uniqueIdx),
        customer_zip_code_prefix: loc.zip,
        customer_city: loc.city,
        customer_state: loc.state,
        customer_name: `${firstNames[i % firstNames.length]} ${lastNames[(i * 3) % lastNames.length]}`
      });
    }

    // 5. Products (36 curated Brazilian marketplace products across all 14 categories)
    const productCatalog = [
      { cat: 'informatica_acessorios', title: 'Teclado Mecanico RGB ABNT2', price: 249.90, weight: 920, l: 44, h: 5, w: 15, emoji: '⌨️', desc: 'Teclado gamer layout ABNT2 brasileiro com switches tatil e iluminacao RGB.' },
      { cat: 'informatica_acessorios', title: 'Mouse Wireless Ergonomico 2400DPI', price: 89.90, weight: 180, l: 14, h: 6, w: 9, emoji: '🖱️', desc: 'Mouse sem fio recarregavel USB-C silencioso para produtividade.' },
      { cat: 'informatica_acessorios', title: 'Hub USB-C 7 em 1 HDMI 4K', price: 159.00, weight: 140, l: 15, h: 3, w: 8, emoji: '🔌', desc: 'Adaptador aluminio com HDMI 4K, leitor SD e 3 portas USB 3.0.' },
      { cat: 'eletronicos', title: 'Fone Bluetooth Cancelamento Ruido', price: 329.00, weight: 380, l: 21, h: 10, w: 18, emoji: '🎧', desc: 'Headphone over-ear com bateria de 35h e cancelamento ativo de ruido.' },
      { cat: 'eletronicos', title: 'Caixa de Som Portatil IPX7 20W', price: 199.50, weight: 620, l: 20, h: 9, w: 9, emoji: '🔊', desc: 'Speaker bluetooth resistente a agua ideal para praia e piscina.' },
      { cat: 'eletronicos', title: 'Smart TV Box 4K Android HDR', price: 219.00, weight: 410, l: 16, h: 6, w: 16, emoji: '📺', desc: 'Receptor streaming Ultra HD Wi-Fi dual band com controle de voz.' },
      { cat: 'cama_mesa_banho', title: 'Jogo de Cama Casal Algodao 400 Fios', price: 289.00, weight: 1850, l: 38, h: 12, w: 30, emoji: '🛏️', desc: 'Lencol 4 pecas em algodao egipcio macio e respiravel.' },
      { cat: 'cama_mesa_banho', title: 'Kit 4 Toalhas de Banho Gigantes', price: 149.90, weight: 1600, l: 36, h: 14, w: 28, emoji: '🛁', desc: 'Toalhas 100% algodao alta absorcao 500g/m2.' },
      { cat: 'cama_mesa_banho', title: 'Edredom Dupla Face Microfibra', price: 179.00, weight: 2100, l: 45, h: 18, w: 35, emoji: '🛋️', desc: 'Edredom macio antialergico para noites confortaveis.' },
      { cat: 'beleza_saude', title: 'Serum Vitamina C 20% + Acido Hialuronico', price: 79.90, weight: 120, l: 12, h: 5, w: 5, emoji: '🧴', desc: 'Tratamento facial antioxidante iluminador dermatologicamente testado.' },
      { cat: 'beleza_saude', title: 'Escova Secadora Alisadora 1200W', price: 169.00, weight: 650, l: 35, h: 10, w: 10, emoji: '💇', desc: 'Escova rotativa ceramica com ions negativos bivolt.' },
      { cat: 'beleza_saude', title: 'Monitor de Pressao Arterial Digital', price: 139.00, weight: 420, l: 16, h: 10, w: 12, emoji: '🩺', desc: 'Aparelho automatico de braco com memoria para 2 usuarios.' },
      { cat: 'esporte_lazer', title: 'Tapete Yoga TPE Antiderrapante 6mm', price: 119.00, weight: 950, l: 62, h: 14, w: 14, emoji: '🧘', desc: 'Tapete ecologico de alta densidade com alca de transporte.' },
      { cat: 'esporte_lazer', title: 'Kit Halteres Ajustaveis 20kg', price: 299.00, weight: 20500, l: 45, h: 24, w: 24, emoji: '🏋️', desc: 'Conjunto completo com barra rosqueada e anilhas revestidas.' },
      { cat: 'esporte_lazer', title: 'Garrafa Termica Inox 1 Litro', price: 84.90, weight: 440, l: 29, h: 10, w: 10, emoji: '🚴', desc: 'Conserva bebidas geladas por 24h e quentes por 12h.' },
      { cat: 'moveis_decoracao', title: 'Luminaria de Mesa Articulada Industrial', price: 134.90, weight: 1250, l: 40, h: 18, w: 18, emoji: '💡', desc: 'Abajur estilo vintage em aco escovado para home office.' },
      { cat: 'moveis_decoracao', title: 'Kit 3 Quadros Decorativos Minimalistas', price: 112.00, weight: 1400, l: 48, h: 8, w: 34, emoji: '🖼️', desc: 'Moldura madeira reflorestada com vidro protetor 30x40cm.' },
      { cat: 'moveis_decoracao', title: 'Cadeira Escritorio Ergonomica Mesh', price: 689.00, weight: 11800, l: 65, h: 32, w: 60, emoji: '🪑', desc: 'Apoio lombar ajustavel, pistao classe 4 e tela respiravel.' },
      { cat: 'utilidades_domesticas', title: 'Fritadeira Eletrica Air Fryer 4.5L', price: 379.00, weight: 4200, l: 35, h: 36, w: 32, emoji: '🍳', desc: 'Cesto antiaderente removivel e timer de 60 minutos 1500W.' },
      { cat: 'utilidades_domesticas', title: 'Cafeteira Prensa Francesa Vidro 800ml', price: 94.00, weight: 580, l: 22, h: 12, w: 12, emoji: '☕', desc: 'Vidro borossilicato resistente ao calor com filtro duplo inox.' },
      { cat: 'utilidades_domesticas', title: 'Conjunto Potes Hermeticos 10 Pecas', price: 129.90, weight: 1350, l: 32, h: 20, w: 24, emoji: '🥣', desc: 'Livre de BPA com vedacao em silicone para despensa organizada.' },
      { cat: 'relogios_presentes', title: 'Relogio Cronografo Couro Classico', price: 349.00, weight: 260, l: 12, h: 8, w: 12, emoji: '⌚', desc: 'Caixa em aco inoxidavel 42mm resistente a agua 5ATM.' },
      { cat: 'relogios_presentes', title: 'Smartwatch Fitness AMOLED GPS', price: 429.00, weight: 190, l: 11, h: 6, w: 10, emoji: '⌚', desc: 'Monitoramento cardiaco, oxigenio no sangue e 14 dias de bateria.' },
      { cat: 'telefonia', title: 'Carregador Turbo GaN 65W Dupla Porta', price: 139.00, weight: 160, l: 11, h: 4, w: 8, emoji: '🔋', desc: 'Tecnologia GaN compacta com Power Delivery para notebook e celular.' },
      { cat: 'telefonia', title: 'Suporte Veicular Magnetico MagSafe', price: 69.90, weight: 130, l: 10, h: 6, w: 9, emoji: '📱', desc: 'Fixacao firme na saida de ar com rotacao 360 graus.' },
      { cat: 'automotivo', title: 'Aspirador Portatil Automotivo 12V', price: 118.00, weight: 880, l: 34, h: 12, w: 12, emoji: '🚗', desc: 'Succao ciclonica com filtro HEPA lavavel e cabo de 4 metros.' },
      { cat: 'automotivo', title: 'Compressor de Ar Digital Portatil', price: 189.00, weight: 740, l: 20, h: 9, w: 14, emoji: '🛞', desc: 'Calibrador sem fio com lanterna LED e desligamento automatico.' },
      { cat: 'brinquedos', title: 'Blocos de Montar Cidade Espacial 520p', price: 149.00, weight: 820, l: 36, h: 8, w: 26, emoji: '🧱', desc: 'Kit educativo criativo compativel para criancas acima de 6 anos.' },
      { cat: 'brinquedos', title: 'Jogo de Tabuleiro Estrategia Familiar', price: 129.00, weight: 950, l: 30, h: 7, w: 30, emoji: '🎲', desc: 'Diversao garantida para 2 a 6 jogadores com pecas em madeira.' },
      { cat: 'cool_stuff', title: 'Mochila Antifurto Impermeavel Notebook', price: 189.90, weight: 890, l: 46, h: 16, w: 32, emoji: '🎒', desc: 'Porta USB externa e compartimento acolchoado ate 15.6 polegadas.' },
      { cat: 'cool_stuff', title: 'Lampada Projetor Galaxia Nebulosa', price: 154.00, weight: 460, l: 18, h: 14, w: 16, emoji: '🌌', desc: 'Controle remoto com temporizador e 8 modos de projecao LED.' },
      { cat: 'perfumaria', title: 'Perfume Eau de Parfum Amadeirado 100ml', price: 259.00, weight: 390, l: 15, h: 7, w: 9, emoji: '✨', desc: 'Fragrancia marcante com notas de cedro, bergamota e ambar.' },
      { cat: 'perfumaria', title: 'Colonia Floral Fresca Brasileira 75ml', price: 139.00, weight: 310, l: 14, h: 6, w: 8, emoji: '🌸', desc: 'Notas citricas e florais inspiradas na flora tropical.' },
      { cat: 'livros_interesse_geral', title: 'Box Ciencia de Dados & SQL Pratico', price: 144.00, weight: 1120, l: 24, h: 8, w: 17, emoji: '📚', desc: 'Guia completo de modelagem relacional, consultas SQL e analytics.' },
      { cat: 'livros_interesse_geral', title: 'Desenvolvimento Web Moderno Full Stack', price: 98.00, weight: 640, l: 23, h: 4, w: 16, emoji: '📖', desc: 'Arquitetura limpa com HTML5, CSS3, Tailwind e JavaScript puro.' },
      { cat: 'eletronicos', title: 'Webcam Full HD 1080p Microfone Duplo', price: 179.00, weight: 230, l: 12, h: 7, w: 10, emoji: '📷', desc: 'Correcao automatica de luz e clipe universal para monitor.' }
    ];

    const products = productCatalog.map((p, idx) => ({
      product_id: hexId('prod', idx + 1),
      product_category_name: p.cat,
      product_name_lenght: p.title.length,
      product_description_lenght: p.desc.length,
      product_photos_qty: Math.floor(rand() * 4) + 1,
      product_weight_g: p.weight,
      product_length_cm: p.l,
      product_height_cm: p.h,
      product_width_cm: p.w,
      // Storefront enrichment fields
      title: p.title,
      description: p.desc,
      price_brl: p.price,
      stock_qty: Math.floor(rand() * 35) + 8,
      emoji: p.emoji,
      default_seller_id: sellers[idx % sellers.length].seller_id
    }));

    // 6. Generate 220 Orders across Jan 2017 - Aug 2018 (Authentic Olist Window)
    const orders = [];
    const order_items = [];
    const order_payments = [];
    const order_reviews = [];

    const positiveComments = [
      { title: 'Excelente!', msg: 'Produto chegou antes do prazo e com otima qualidade. Recomendo muito!' },
      { title: 'Muito bom', msg: 'Entrega super rapida e bem embalado. Atendeu totalmente minhas expectativas.' },
      { title: 'Adorei', msg: 'Custo beneficio excelente, vendedor atencioso.' },
      { title: 'Perfeito', msg: 'Igualzinho ao anuncio, comprarei novamente.' },
      { title: 'Superou expectativas', msg: 'Qualidade impecavel e frete justo.' }
    ];
    const neutralComments = [
      { title: 'Bom produto', msg: 'Produto ok, porem a caixa veio um pouco amassada.' },
      { title: 'Razoavel', msg: 'Demorou um pouco mais que o esperado, mas funciona bem.' },
      { title: 'Regular', msg: 'Material simples pelo preco pago.' }
    ];
    const negativeComments = [
      { title: 'Atraso na entrega', msg: 'Demorou muito alem do prazo estimado, fiquei decepcionado com o frete.' },
      { title: 'Nao recomendo', msg: 'Entrega atrasada e suporte demorou para responder.' },
      { title: 'Problema no envio', msg: 'Pedido demorou 10 dias alem da previsao.' }
    ];

    const startEpoch = Date.UTC(2017, 0, 5, 9, 0, 0);
    const endEpoch = Date.UTC(2018, 7, 25, 20, 0, 0);

    const totalOrders = 220;
    for (let i = 0; i < totalOrders; i++) {
      const orderId = hexId('ord', i + 1);
      const customer = pick(customers);

      // Slight seasonal growth toward late 2017 (Black Friday) and 2018
      const progress = Math.pow(rand(), 0.85);
      const purchaseMs = startEpoch + progress * (endEpoch - startEpoch);
      const purchaseDate = new Date(purchaseMs);

      const approvedDate = new Date(purchaseMs + (1 + rand() * 18) * 3600 * 1000);
      const carrierDate = new Date(approvedDate.getTime() + (1 + rand() * 3) * 86400 * 1000);

      // Estimated delivery: 8 to 18 days
      const estDays = 8 + Math.floor(rand() * 11);
      const estimatedDate = new Date(purchaseMs + estDays * 86400 * 1000);

      // Status distribution (~93% delivered, 3% shipped, 2% invoiced, 2% canceled)
      const statusRoll = rand();
      let orderStatus = 'delivered';
      if (statusRoll > 0.98) orderStatus = 'canceled';
      else if (statusRoll > 0.96) orderStatus = 'invoiced';
      else if (statusRoll > 0.93) orderStatus = 'shipped';

      // ~12% late deliveries to reveal realistic delivery-vs-rating analytics!
      const isLate = orderStatus === 'delivered' && rand() < 0.14;
      const actualDeliveryDays = isLate
        ? estDays + 2 + Math.floor(rand() * 10)
        : Math.max(3, estDays - Math.floor(rand() * 6));
      const deliveredDate =
        orderStatus === 'delivered'
          ? new Date(purchaseMs + actualDeliveryDays * 86400 * 1000)
          : null;

      orders.push({
        order_id: orderId,
        customer_id: customer.customer_id,
        order_status: orderStatus,
        order_purchase_timestamp: formatTimestamp(purchaseDate),
        order_approved_at: orderStatus === 'canceled' ? '' : formatTimestamp(approvedDate),
        order_delivered_carrier_date:
          orderStatus === 'delivered' || orderStatus === 'shipped'
            ? formatTimestamp(carrierDate)
            : '',
        order_delivered_customer_date: deliveredDate ? formatTimestamp(deliveredDate) : '',
        order_estimated_delivery_date: formatTimestamp(estimatedDate)
      });

      // Order Items (1 to 3 items per order)
      const itemCount = rand() < 0.78 ? 1 : rand() < 0.92 ? 2 : 3;
      let orderTotal = 0;

      for (let itemSeq = 1; itemSeq <= itemCount; itemSeq++) {
        const prod = pick(products);
        const seller =
          sellers.find((s) => s.seller_id === prod.default_seller_id) || pick(sellers);
        const sameState = seller.seller_state === customer.customer_state;
        const baseFreight = sameState ? 12.5 : 22.0;
        const weightFreight = (prod.product_weight_g / 1000) * (sameState ? 3.2 : 6.4);
        const freightValue = Number((baseFreight + weightFreight + rand() * 6).toFixed(2));
        const itemPrice = Number((prod.price_brl * (0.95 + rand() * 0.1)).toFixed(2));

        orderTotal += itemPrice + freightValue;

        const shippingLimit = new Date(approvedDate.getTime() + 4 * 86400 * 1000);
        order_items.push({
          order_id: orderId,
          order_item_id: itemSeq,
          product_id: prod.product_id,
          seller_id: seller.seller_id,
          shipping_limit_date: formatTimestamp(shippingLimit),
          price: itemPrice,
          freight_value: freightValue
        });
      }

      // Order Payments (credit_card ~74%, boleto ~19%, voucher ~5%, debit_card ~2%)
      const payRoll = rand();
      let paymentType = 'credit_card';
      if (payRoll > 0.98) paymentType = 'debit_card';
      else if (payRoll > 0.93) paymentType = 'voucher';
      else if (payRoll > 0.74) paymentType = 'boleto';

      const installments =
        paymentType === 'credit_card'
          ? orderTotal > 300
            ? Math.floor(rand() * 8) + 2
            : Math.floor(rand() * 4) + 1
          : 1;

      if (paymentType === 'voucher' && orderTotal > 100) {
        const voucherPart = Number((orderTotal * 0.35).toFixed(2));
        const cardPart = Number((orderTotal - voucherPart).toFixed(2));
        order_payments.push({
          order_id: orderId,
          payment_sequential: 1,
          payment_type: 'voucher',
          payment_installments: 1,
          payment_value: voucherPart
        });
        order_payments.push({
          order_id: orderId,
          payment_sequential: 2,
          payment_type: 'credit_card',
          payment_installments: Math.max(1, Math.floor(rand() * 3) + 1),
          payment_value: cardPart
        });
      } else {
        order_payments.push({
          order_id: orderId,
          payment_sequential: 1,
          payment_type: paymentType,
          payment_installments: installments,
          payment_value: Number(orderTotal.toFixed(2))
        });
      }

      // Order Reviews (generated for ~92% of delivered/canceled orders)
      if (orderStatus === 'delivered' || orderStatus === 'canceled') {
        let score;
        if (orderStatus === 'canceled') {
          score = rand() < 0.75 ? 1 : 2;
        } else if (isLate) {
          score = rand() < 0.55 ? 1 : rand() < 0.85 ? 2 : 3;
        } else {
          const r = rand();
          score = r < 0.62 ? 5 : r < 0.85 ? 4 : r < 0.94 ? 3 : 2;
        }

        const commentPool =
          score >= 4 ? positiveComments : score === 3 ? neutralComments : negativeComments;
        const c = pick(commentPool);
        const reviewCreated = new Date(
          (deliveredDate || estimatedDate).getTime() + 1 * 86400 * 1000
        );
        const reviewAnswered = new Date(reviewCreated.getTime() + (1 + rand() * 3) * 86400 * 1000);

        order_reviews.push({
          review_id: hexId('rev', i + 1),
          order_id: orderId,
          review_score: score,
          review_comment_title: rand() < 0.65 ? c.title : '',
          review_comment_message: rand() < 0.72 ? c.msg : '',
          review_creation_date: formatTimestamp(reviewCreated),
          review_answer_timestamp: formatTimestamp(reviewAnswered)
        });
      }
    }

    return {
      customers,
      sellers,
      product_category_translation,
      products,
      orders,
      order_items,
      order_payments,
      order_reviews,
      geolocation
    };
  }

  return { generate };
})();
