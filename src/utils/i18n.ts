import type { LanguageCode } from '../types';

export interface Translations {
  nav: {
    home: string;
    store: string;
    feedReels: string;
    vendors: string;
    myAccount: string;
    contact: string;
    searchPlaceholder: string;
    signIn: string;
    cartAria: string;
    messages: string;
    notifications: string;
  };
  hero: {
    badge: string;
    title: string;
    subtitle: string;
    exploreStore: string;
    becomeVendor: string;
  };
  home: {
    exploreByFormat: string;
    popularCategories: string;
    viewAllStore: string;
    exploredGenres: string;
    clickToFilter: string;
    curatedSelection: string;
    featuredProducts: string;
    exploreFeatured: string;
    trending: string;
    bestSelling: string;
    newArrivals: string;
    recentReleases: string;
    loadingCatalog: string;
    creatorLabel: string;
    creatorDesc: string;
    viewCreatorProfile: string;
    ecosystemLabel: string;
    ecosystemTitle: string;
    ecosystemDesc: string;
    goToVendors: string;
    adminPanel: string;
  };
  store: {
    eyebrow: string;
    title: string;
    subtitle: string;
    all: string;
    results: string;
    searchCatalogPlaceholder: string;
    allGenres: string;
    sortFeatured: string;
    sortBestSelling: string;
    sortRecent: string;
    sortPriceAsc: string;
    sortPriceDesc: string;
    sortBpmAsc: string;
    emptyTitle: string;
    emptyDesc: string;
    resetFilters: string;
    allCurrencies: string;
    countryRule: string;
    onlyCurrency: string;
    displayCurrencyLabel: string;
    nativeOnly: string;
  };
  accountMenu: {
    guestTitle: string;
    guestSubtitle: string;
    signInOrRegister: string;
    profile: string;
    feedReels: string;
    savedPosts: string;
    messages: string;
    notifications: string;
    publicArtistProfile: string;
    editProfile: string;
    settings: string;
    contactSupport: string;
    reportProblem: string;
    shareProfile: string;
    vendorPanel: string;
    adminPanel: string;
    logout: string;
    shareViaWhatsApp: string;
    shareViaInstagram: string;
    shareViaFacebook: string;
    copyLink: string;
    linkCopied: string;
    instagramCopied: string;
    navigationTitle: string;
  };
  settingsModal: {
    title: string;
    subtitle: string;
    languageLabel: string;
    currencyLabel: string;
    currencyHint: string;
    countryLabel: string;
    save: string;
    saved: string;
    close: string;
  };
  reportModal: {
    title: string;
    subtitle: string;
    typeLabel: string;
    typeProblem: string;
    typeSupport: string;
    categoryLabel: string;
    subjectLabel: string;
    subjectPlaceholder: string;
    emailLabel: string;
    messageLabel: string;
    messagePlaceholder: string;
    submit: string;
    submitting: string;
    successTitle: string;
    successDesc: string;
    close: string;
  };
  cart: {
    title: string;
    emptyTitle: string;
    emptyDesc: string;
    submitting: string;
    continueExploring: string;
    orderNumberPrefix: string;
    multiCurrencyNote: string;
  };
  feed: {
    eyebrow: string;
    title: string;
    subtitle: string;
    freeBadge: string;
    createPost: string;
    savedShortcut: string;
    tabAll: string;
    tabReels: string;
    tabAudio: string;
    tabFollowing: string;
    emptyTitle: string;
    emptyDesc: string;
    emptyFollowingDesc: string;
    loadMore: string;
    loadingMore: string;
    like: string;
    comments: string;
    share: string;
    save: string;
    saved: string;
    report: string;
    edit: string;
    delete: string;
    confirmDelete: string;
    reply: string;
    writeComment: string;
    sendComment: string;
    linkCopied: string;
    composerTitle: string;
    composerSubtitle: string;
    mediaTypeVideo: string;
    mediaTypeAudio: string;
    selectMediaFile: string;
    selectCoverFile: string;
    titleLabel: string;
    titlePlaceholder: string;
    categoryLabel: string;
    descriptionLabel: string;
    descriptionPlaceholder: string;
    previewLabel: string;
    publish: string;
    publishing: string;
    limitsNote: string;
    savedTitle: string;
    savedSubtitle: string;
    savedEmptyTitle: string;
    savedEmptyDesc: string;
    backToFeed: string;
    notificationsTitle: string;
    markAllRead: string;
    notificationsEmpty: string;
  };
  security: {
    sectionTitle: string;
    sectionSubtitle: string;
    twoFactorTitle: string;
    twoFactorEnabled: string;
    twoFactorDisabled: string;
    sessionsRevoked: string;
  };
  recovery: {
    forgotPassword: string;
    title: string;
    emailChannel: string;
    smsChannel: string;
    altChannel: string;
  };
}

const DICTIONARIES: Record<LanguageCode, Translations> = {
  es: {
    nav: {
      home: 'Inicio',
      store: 'Tienda',
      feedReels: 'Feed / Reels',
      vendors: 'Vendedores',
      myAccount: 'Mi cuenta',
      contact: 'Contacto',
      searchPlaceholder: 'Buscar beats, letras...',
      signIn: 'Iniciar sesión',
      cartAria: 'Abrir carrito de compras',
      messages: 'Mensajes',
      notifications: 'Notificaciones',
    },
    hero: {
      badge: 'Marketplace musical digital · COP · MXN · USD · EUR',
      title: 'Tu idea. Tu sonido. Tu canción.',
      subtitle: 'Descubre, compra y vende música en un espacio creado para el talento.',
      exploreStore: 'Explorar tienda',
      becomeVendor: 'Conviértete en vendedor',
    },
    home: {
      exploreByFormat: 'Explora por formato',
      popularCategories: 'Categorías populares',
      viewAllStore: 'Ver toda la tienda',
      exploredGenres: 'Géneros musicales explorados',
      clickToFilter: 'Haz clic para filtrar el catálogo',
      curatedSelection: 'Selección curada',
      featuredProducts: 'Productos destacados',
      exploreFeatured: 'Explorar destacados',
      trending: 'Tendencias',
      bestSelling: 'Productos más vendidos',
      newArrivals: 'Novedades',
      recentReleases: 'Lanzamientos recientes',
      loadingCatalog: 'Cargando catálogo musical...',
      creatorLabel: 'Artista Musical · Creador y Propietario',
      creatorDesc:
        'Conoce el perfil oficial del creador de Sound Lab Beats, sus proyectos musicales y producciones exclusivas.',
      viewCreatorProfile: 'Ver perfil de BRYANTH GARCIA',
      ecosystemLabel: 'Ecosistema para productores y compositores',
      ecosystemTitle: '¿Produces beats, compones letras o brindas servicios de mezcla?',
      ecosystemDesc:
        'Solicita tu cuenta de vendedor en Sound Lab Beats, publica en COP, MXN, USD o EUR y gestiona tus ingresos desde tu billetera de estudio.',
      goToVendors: 'Ir a Vendedores',
      adminPanel: 'Panel Administrativo',
    },
    store: {
      eyebrow: 'Marketplace musical · COP · MXN · USD · EUR',
      title: 'Tienda Sound Lab Beats',
      subtitle:
        'Escucha vistas previas reales sin salir del catálogo y explora productos por país y moneda.',
      all: 'Todos',
      results: 'resultados',
      searchCatalogPlaceholder: 'Buscar por título, productor o género...',
      allGenres: 'Género: Todos',
      sortFeatured: 'Orden: Destacados',
      sortBestSelling: 'Más vendidos',
      sortRecent: 'Más recientes',
      sortPriceAsc: 'Precio: menor a mayor',
      sortPriceDesc: 'Precio: mayor a menor',
      sortBpmAsc: 'BPM: menor a mayor',
      emptyTitle: 'No encontramos productos con esos filtros',
      emptyDesc: 'Prueba cambiando la moneda (COP / MXN / USD / EUR) o restableciendo los filtros.',
      resetFilters: 'Restablecer filtros',
      allCurrencies: 'COP · MXN · USD · EUR',
      countryRule: 'Regla país',
      onlyCurrency: 'Solo',
      displayCurrencyLabel: 'Moneda de vista',
      nativeOnly: 'Original del producto',
    },
    accountMenu: {
      guestTitle: 'Cuenta Sound Lab Beats',
      guestSubtitle: 'Inicia sesión para gestionar pedidos, perfil y descargas.',
      signInOrRegister: 'Iniciar sesión / Registrarse',
      profile: 'Perfil',
      feedReels: 'Feed / Reels Musical',
      savedPosts: 'Guardados',
      messages: 'Mensajes privados',
      notifications: 'Notificaciones',
      publicArtistProfile: 'Perfil público de artista',
      editProfile: 'Editar perfil',
      settings: 'Configuración',
      contactSupport: 'Contactar soporte',
      reportProblem: 'Informar un problema',
      shareProfile: 'Compartir perfil',
      vendorPanel: 'Panel de Vendedores',
      adminPanel: 'Panel Administrativo',
      logout: 'Cerrar sesión',
      shareViaWhatsApp: 'WhatsApp',
      shareViaInstagram: 'Instagram',
      shareViaFacebook: 'Facebook',
      copyLink: 'Copiar link',
      linkCopied: 'Enlace copiado al portapapeles',
      instagramCopied: 'Enlace copiado. Abriendo Instagram para compartir...',
      navigationTitle: 'Navegación',
    },
    settingsModal: {
      title: 'Configuración de cuenta y región',
      subtitle: 'Personaliza el idioma, moneda y país de navegación en Sound Lab Beats.',
      languageLabel: 'Idioma de la plataforma',
      currencyLabel: 'Moneda preferida',
      currencyHint:
        'Mostramos equivalencia referencial en tu moneda elegida; los cobros se liquidan en la moneda original de cada producto.',
      countryLabel: 'País / Región (América y España)',
      save: 'Guardar configuración',
      saved: 'Preferencias actualizadas',
      close: 'Cerrar',
    },
    reportModal: {
      title: 'Informar un problema o contactar soporte',
      subtitle: 'Cuéntanos qué ocurrió o en qué podemos ayudarte dentro de Sound Lab Beats.',
      typeLabel: 'Tipo de solicitud',
      typeProblem: 'Informar un problema técnico',
      typeSupport: 'Contactar soporte al cliente',
      categoryLabel: 'Área relacionada',
      subjectLabel: 'Asunto',
      subjectPlaceholder: 'Ej. No carga la vista previa de audio o duda con pedido',
      emailLabel: 'Correo de contacto',
      messageLabel: 'Descripción detallada',
      messagePlaceholder: 'Describe lo sucedido, producto o paso donde ocurrió el inconveniente...',
      submit: 'Enviar reporte',
      submitting: 'Enviando...',
      successTitle: 'Reporte enviado al equipo',
      successDesc: 'Registramos tu mensaje correctamente para revisión del equipo de Sound Lab Beats.',
      close: 'Cerrar',
    },
    cart: {
      title: 'Carrito de compras',
      emptyTitle: 'Tu carrito está vacío',
      emptyDesc:
        'Agrega beats, letras, canciones completas o servicios musicales desde la tienda.',
      submitting: 'Iniciando pago seguro...',
      continueExploring: 'Seguir explorando',
      orderNumberPrefix: 'Orden',
      multiCurrencyNote:
        'Cada moneda (COP, MXN, USD, EUR) se liquida en operaciones separadas.',
    },
    feed: {
      eyebrow: 'Comunidad musical abierta · 100% Gratuito',
      title: 'Feed / Reels Musicales',
      subtitle:
        'Comparte gratis tus reels, canciones, maquetas, freestyles e instrumentales. Disponible para compradores, vendedores y artistas sin plan de pago.',
      freeBadge: 'Publicación gratuita · Sin planes de pago',
      createPost: 'Crear publicación',
      savedShortcut: 'Guardados',
      tabAll: 'Todos',
      tabReels: 'Reels / Video',
      tabAudio: 'Música y Demos',
      tabFollowing: 'Siguiendo',
      emptyTitle: 'Aún no hay publicaciones aquí',
      emptyDesc:
        'Sé el primero en subir un reel vertical, canción o adelanto de estudio totalmente gratis.',
      emptyFollowingDesc:
        'Aún no sigues cuentas con publicaciones activas o inicia sesión para ver tu feed personalizado.',
      loadMore: 'Cargar más publicaciones',
      loadingMore: 'Cargando publicaciones...',
      like: 'Me gusta',
      comments: 'Comentarios',
      share: 'Compartir',
      save: 'Guardar',
      saved: 'Guardado',
      report: 'Denunciar',
      edit: 'Editar',
      delete: 'Eliminar',
      confirmDelete: 'Confirmar eliminación',
      reply: 'Responder',
      writeComment: 'Escribe un comentario...',
      sendComment: 'Comentar',
      linkCopied: 'Enlace de la publicación copiado',
      composerTitle: 'Crear publicación gratuita',
      composerSubtitle:
        'Sube un video corto (Reel) o canción/demo gratis. No requiere suscripción ni plan de vendedor.',
      mediaTypeVideo: 'Video / Reel',
      mediaTypeAudio: 'Canción / Audio',
      selectMediaFile: 'Seleccionar archivo',
      selectCoverFile: 'Portada opcional (JPG, PNG, WebP)',
      titleLabel: 'Título (opcional)',
      titlePlaceholder: 'Ej. Maqueta Trap Nocturno · Preview',
      categoryLabel: 'Etiqueta musical',
      descriptionLabel: 'Descripción',
      descriptionPlaceholder: 'Cuenta sobre tu canción, vibra, colaboradores o proceso...',
      previewLabel: 'Vista previa antes de publicar',
      publish: 'Publicar ahora',
      publishing: 'Subiendo y publicando...',
      limitsNote:
        'Gratis para todas las cuentas: Video / Reel (MP4, WebM, MOV) hasta 5 minutos con conversión automática a MP4 (H.264 + AAC) de alta calidad · Fotografías (JPG, PNG, WebP) conservando nitidez original · Audio (MP3, WAV, OGG, M4A, AAC).',
      savedTitle: 'Publicaciones guardadas',
      savedSubtitle:
        'Colección privada visible únicamente en tu cuenta para escuchar y revisar cuando quieras.',
      savedEmptyTitle: 'No tienes publicaciones guardadas',
      savedEmptyDesc:
        'Guarda videos, canciones o maquetas desde el Feed / Reels para acceder rápidamente aquí.',
      backToFeed: 'Volver al Feed / Reels',
      notificationsTitle: 'Notificaciones',
      markAllRead: 'Marcar todo leído',
      notificationsEmpty: 'No tienes notificaciones recientes todavía.',
    },
    security: {
      sectionTitle: 'Seguridad de cuenta y verificación en dos pasos',
      sectionSubtitle: 'Gestiona tu correo, teléfono SMS, contraseña, sesiones activas y protección 2FA.',
      twoFactorTitle: 'Verificación en dos pasos (2FA)',
      twoFactorEnabled: 'Protección 2FA activa',
      twoFactorDisabled: '2FA opcional desactivado',
      sessionsRevoked: 'Todas las demás sesiones fueron cerradas.',
    },
    recovery: {
      forgotPassword: '¿Olvidaste tu contraseña?',
      title: 'Recuperar acceso a tu cuenta',
      emailChannel: 'Correo electrónico',
      smsChannel: 'Teléfono / SMS',
      altChannel: 'Sin acceso a correo ni teléfono',
    },
  },
  en: {
    nav: {
      home: 'Home',
      store: 'Store',
      feedReels: 'Feed / Reels',
      vendors: 'Vendors',
      myAccount: 'My Account',
      contact: 'Contact',
      searchPlaceholder: 'Search beats, lyrics...',
      signIn: 'Sign in',
      cartAria: 'Open shopping cart',
      messages: 'Messages',
      notifications: 'Notifications',
    },
    hero: {
      badge: 'Digital music marketplace · COP · MXN · USD · EUR',
      title: 'Your idea. Your sound. Your song.',
      subtitle: 'Discover, buy, and sell music in a space built for real talent.',
      exploreStore: 'Explore store',
      becomeVendor: 'Become a seller',
    },
    home: {
      exploreByFormat: 'Explore by format',
      popularCategories: 'Popular categories',
      viewAllStore: 'View full store',
      exploredGenres: 'Explored music genres',
      clickToFilter: 'Click to filter the catalog',
      curatedSelection: 'Curated selection',
      featuredProducts: 'Featured products',
      exploreFeatured: 'Explore featured',
      trending: 'Trending',
      bestSelling: 'Best selling products',
      newArrivals: 'New arrivals',
      recentReleases: 'Recent releases',
      loadingCatalog: 'Loading music catalog...',
      creatorLabel: 'Music Artist · Founder & Owner',
      creatorDesc:
        'Discover the official profile of the Sound Lab Beats creator, musical projects, and exclusive productions.',
      viewCreatorProfile: 'View BRYANTH GARCIA profile',
      ecosystemLabel: 'Ecosystem for producers and songwriters',
      ecosystemTitle: 'Do you produce beats, write lyrics, or offer mixing services?',
      ecosystemDesc:
        'Apply for your Sound Lab Beats seller account, publish in COP, MXN, USD, or EUR, and track earnings in your studio wallet.',
      goToVendors: 'Go to Vendors',
      adminPanel: 'Admin Panel',
    },
    store: {
      eyebrow: 'Music marketplace · COP · MXN · USD · EUR',
      title: 'Sound Lab Beats Store',
      subtitle: 'Listen to real audio previews right from the catalog and filter by country and currency.',
      all: 'All',
      results: 'results',
      searchCatalogPlaceholder: 'Search by title, producer, or genre...',
      allGenres: 'Genre: All',
      sortFeatured: 'Sort: Featured',
      sortBestSelling: 'Best selling',
      sortRecent: 'Most recent',
      sortPriceAsc: 'Price: low to high',
      sortPriceDesc: 'Price: high to low',
      sortBpmAsc: 'BPM: low to high',
      emptyTitle: 'No products match these filters',
      emptyDesc: 'Try switching currencies (COP / MXN / USD / EUR) or resetting filters.',
      resetFilters: 'Reset filters',
      allCurrencies: 'COP · MXN · USD · EUR',
      countryRule: 'Country rule',
      onlyCurrency: 'Only',
      displayCurrencyLabel: 'Display currency',
      nativeOnly: 'Product original currency',
    },
    accountMenu: {
      guestTitle: 'Sound Lab Beats Account',
      guestSubtitle: 'Sign in to manage orders, profile, and downloads.',
      signInOrRegister: 'Sign in / Register',
      profile: 'Profile',
      feedReels: 'Music Feed / Reels',
      savedPosts: 'Saved Posts',
      messages: 'Private messages',
      notifications: 'Notifications',
      publicArtistProfile: 'Public artist profile',
      editProfile: 'Edit profile',
      settings: 'Settings',
      contactSupport: 'Contact support',
      reportProblem: 'Report a problem',
      shareProfile: 'Share profile',
      vendorPanel: 'Vendor Panel',
      adminPanel: 'Admin Panel',
      logout: 'Sign out',
      shareViaWhatsApp: 'WhatsApp',
      shareViaInstagram: 'Instagram',
      shareViaFacebook: 'Facebook',
      copyLink: 'Copy link',
      linkCopied: 'Link copied to clipboard',
      instagramCopied: 'Link copied. Opening Instagram to share...',
      navigationTitle: 'Navigation',
    },
    settingsModal: {
      title: 'Account & Region Settings',
      subtitle: 'Customize your language, currency, and country on Sound Lab Beats.',
      languageLabel: 'Platform language',
      currencyLabel: 'Preferred currency',
      currencyHint:
        'Indicative equivalent shown in your preferred currency; orders settle in each product’s original currency.',
      countryLabel: 'Country / Region (Americas & Spain)',
      save: 'Save settings',
      saved: 'Preferences updated',
      close: 'Close',
    },
    reportModal: {
      title: 'Report a problem or contact support',
      subtitle: 'Tell us what happened or how our team can help you on Sound Lab Beats.',
      typeLabel: 'Request type',
      typeProblem: 'Report a technical problem',
      typeSupport: 'Contact customer support',
      categoryLabel: 'Related area',
      subjectLabel: 'Subject',
      subjectPlaceholder: 'E.g. Audio preview issue or order question',
      emailLabel: 'Contact email',
      messageLabel: 'Detailed description',
      messagePlaceholder: 'Describe what happened, the product, or the step where the issue occurred...',
      submit: 'Submit report',
      submitting: 'Sending...',
      successTitle: 'Report submitted',
      successDesc: 'We logged your message for review by the Sound Lab Beats team.',
      close: 'Close',
    },
    cart: {
      title: 'Shopping cart',
      emptyTitle: 'Your cart is empty',
      emptyDesc: 'Add beats, lyrics, full songs, or custom music services from the store.',
      submitting: 'Starting secure payment...',
      continueExploring: 'Keep exploring',
      orderNumberPrefix: 'Order',
      multiCurrencyNote: 'Each currency (COP, MXN, USD, EUR) is settled separately.',
    },
    feed: {
      eyebrow: 'Open music community · 100% Free',
      title: 'Music Feed / Reels',
      subtitle:
        'Share reels, songs, demos, freestyles, and instrumentals for free. Open to buyers, sellers, and creators with no paid plan required.',
      freeBadge: 'Free posting · No paid plans required',
      createPost: 'Create post',
      savedShortcut: 'Saved',
      tabAll: 'All',
      tabReels: 'Reels / Video',
      tabAudio: 'Music & Demos',
      tabFollowing: 'Following',
      emptyTitle: 'No posts yet',
      emptyDesc: 'Be the first to share a vertical reel, song, or studio teaser for free.',
      emptyFollowingDesc:
        'Follow creators to see their posts here, or sign in to view your personalized feed.',
      loadMore: 'Load more posts',
      loadingMore: 'Loading posts...',
      like: 'Like',
      comments: 'Comments',
      share: 'Share',
      save: 'Save',
      saved: 'Saved',
      report: 'Report',
      edit: 'Edit',
      delete: 'Delete',
      confirmDelete: 'Confirm delete',
      reply: 'Reply',
      writeComment: 'Write a comment...',
      sendComment: 'Comment',
      linkCopied: 'Post link copied',
      composerTitle: 'Create free post',
      composerSubtitle:
        'Upload a short video (Reel) or song/demo for free. No seller subscription needed.',
      mediaTypeVideo: 'Video / Reel',
      mediaTypeAudio: 'Song / Audio',
      selectMediaFile: 'Choose file',
      selectCoverFile: 'Optional cover image (JPG, PNG, WebP)',
      titleLabel: 'Title (optional)',
      titlePlaceholder: 'E.g. Late Night Trap Demo · Preview',
      categoryLabel: 'Music tag',
      descriptionLabel: 'Description',
      descriptionPlaceholder: 'Share the story, vibe, credits, or studio session notes...',
      previewLabel: 'Live preview before publishing',
      publish: 'Publish now',
      publishing: 'Uploading & publishing...',
      limitsNote:
        'Free for every account: Video / Reel (MP4, WebM, MOV) up to 5 minutes with automatic high-quality MP4 (H.264 + AAC) optimization · Sharp Photos (JPG, PNG, WebP) · Audio (MP3, WAV, OGG, M4A, AAC).',
      savedTitle: 'Saved posts',
      savedSubtitle: 'Private collection visible only to your account.',
      savedEmptyTitle: 'No saved posts yet',
      savedEmptyDesc: 'Bookmark videos, songs, or demos from Feed / Reels to find them quickly here.',
      backToFeed: 'Back to Feed / Reels',
      notificationsTitle: 'Notifications',
      markAllRead: 'Mark all read',
      notificationsEmpty: 'No recent notifications yet.',
    },
    security: {
      sectionTitle: 'Account Security & Two-Factor Authentication',
      sectionSubtitle: 'Manage verified email, SMS phone, password, active sessions, and 2FA protection.',
      twoFactorTitle: 'Two-Factor Authentication (2FA)',
      twoFactorEnabled: '2FA protection enabled',
      twoFactorDisabled: 'Optional 2FA disabled',
      sessionsRevoked: 'All other active sessions were signed out.',
    },
    recovery: {
      forgotPassword: 'Forgot your password?',
      title: 'Recover account access',
      emailChannel: 'Email address',
      smsChannel: 'Phone / SMS',
      altChannel: 'No access to email or phone',
    },
  },
  pt: {
    nav: {
      home: 'Início',
      store: 'Loja',
      feedReels: 'Feed / Reels',
      vendors: 'Vendedores',
      myAccount: 'Minha conta',
      contact: 'Contato',
      searchPlaceholder: 'Buscar beats, letras...',
      signIn: 'Entrar',
      cartAria: 'Abrir carrinho de compras',
      messages: 'Mensagens',
      notifications: 'Notificações',
    },
    hero: {
      badge: 'Marketplace musical digital · COP · MXN · USD · EUR',
      title: 'Sua ideia. Seu som. Sua música.',
      subtitle: 'Descubra, compre e venda música em um espaço feito para o talento.',
      exploreStore: 'Explorar loja',
      becomeVendor: 'Seja vendedor',
    },
    home: {
      exploreByFormat: 'Explorar por formato',
      popularCategories: 'Categorias populares',
      viewAllStore: 'Ver toda a loja',
      exploredGenres: 'Gêneros musicais explorados',
      clickToFilter: 'Clique para filtrar o catálogo',
      curatedSelection: 'Seleção curada',
      featuredProducts: 'Produtos em destaque',
      exploreFeatured: 'Explorar destaques',
      trending: 'Tendências',
      bestSelling: 'Mais vendidos',
      newArrivals: 'Novidades',
      recentReleases: 'Lançamentos recentes',
      loadingCatalog: 'Carregando catálogo musical...',
      creatorLabel: 'Artista Musical · Criador e Proprietário',
      creatorDesc:
        'Conheça o perfil oficial do criador da Sound Lab Beats, seus projetos musicais e produções exclusivas.',
      viewCreatorProfile: 'Ver perfil de BRYANTH GARCIA',
      ecosystemLabel: 'Ecossistema para produtores e compositores',
      ecosystemTitle: 'Você produz beats, compõe letras ou oferece mixagem?',
      ecosystemDesc:
        'Solicite sua conta de vendedor na Sound Lab Beats, publique em COP, MXN, USD ou EUR e acompanhe seus ganhos na carteira.',
      goToVendors: 'Ir para Vendedores',
      adminPanel: 'Painel Administrativo',
    },
    store: {
      eyebrow: 'Marketplace musical · COP · MXN · USD · EUR',
      title: 'Loja Sound Lab Beats',
      subtitle: 'Ouça prévias no catálogo e explore produtos por país e moeda.',
      all: 'Todos',
      results: 'resultados',
      searchCatalogPlaceholder: 'Buscar por título, produtor ou gênero...',
      allGenres: 'Gênero: Todos',
      sortFeatured: 'Ordem: Destaques',
      sortBestSelling: 'Mais vendidos',
      sortRecent: 'Mais recentes',
      sortPriceAsc: 'Preço: menor para maior',
      sortPriceDesc: 'Preço: maior para menor',
      sortBpmAsc: 'BPM: menor para maior',
      emptyTitle: 'Nenhum produto encontrado com esses filtros',
      emptyDesc: 'Tente trocar a moeda (COP / MXN / USD / EUR) ou limpar os filtros.',
      resetFilters: 'Limpar filtros',
      allCurrencies: 'COP · MXN · USD · EUR',
      countryRule: 'Regra do país',
      onlyCurrency: 'Somente',
      displayCurrencyLabel: 'Moeda de exibição',
      nativeOnly: 'Original do produto',
    },
    accountMenu: {
      guestTitle: 'Conta Sound Lab Beats',
      guestSubtitle: 'Entre para gerenciar pedidos, perfil e downloads.',
      signInOrRegister: 'Entrar / Cadastrar-se',
      profile: 'Perfil',
      feedReels: 'Feed / Reels Musical',
      savedPosts: 'Salvos',
      messages: 'Mensagens privadas',
      notifications: 'Notificações',
      publicArtistProfile: 'Perfil público de artista',
      editProfile: 'Editar perfil',
      settings: 'Configurações',
      contactSupport: 'Contatar suporte',
      reportProblem: 'Informar um problema',
      shareProfile: 'Compartilhar perfil',
      vendorPanel: 'Painel de Vendedores',
      adminPanel: 'Painel Administrativo',
      logout: 'Sair',
      shareViaWhatsApp: 'WhatsApp',
      shareViaInstagram: 'Instagram',
      shareViaFacebook: 'Facebook',
      copyLink: 'Copiar link',
      linkCopied: 'Link copiado para a área de transferência',
      instagramCopied: 'Link copiado. Abrindo Instagram para compartilhar...',
      navigationTitle: 'Navegação',
    },
    settingsModal: {
      title: 'Configurações de conta e região',
      subtitle: 'Personalize idioma, moeda e país na Sound Lab Beats.',
      languageLabel: 'Idioma da plataforma',
      currencyLabel: 'Moeda preferida',
      currencyHint:
        'Exibimos equivalência indicativa na moeda escolhida; pedidos são fechados na moeda original de cada produto.',
      countryLabel: 'País / Região (Américas e Espanha)',
      save: 'Salvar configurações',
      saved: 'Preferências atualizadas',
      close: 'Fechar',
    },
    reportModal: {
      title: 'Informar um problema ou contatar suporte',
      subtitle: 'Conte o que aconteceu ou como nossa equipe pode ajudar você na Sound Lab Beats.',
      typeLabel: 'Tipo de solicitação',
      typeProblem: 'Informar um problema técnico',
      typeSupport: 'Contatar suporte ao cliente',
      categoryLabel: 'Área relacionada',
      subjectLabel: 'Assunto',
      subjectPlaceholder: 'Ex.: Problema no áudio ou dúvida sobre pedido',
      emailLabel: 'E-mail de contato',
      messageLabel: 'Descrição detalhada',
      messagePlaceholder: 'Descreva o ocorrido, produto ou etapa em que o problema apareceu...',
      submit: 'Enviar relato',
      submitting: 'Enviando...',
      successTitle: 'Relato enviado',
      successDesc: 'Registramos sua mensagem para análise da equipe Sound Lab Beats.',
      close: 'Fechar',
    },
    cart: {
      title: 'Carrinho de compras',
      emptyTitle: 'Seu carrinho está vazio',
      emptyDesc: 'Adicione beats, letras, músicas completas ou serviços musicais na loja.',
      submitting: 'Iniciando pagamento seguro...',
      continueExploring: 'Continuar explorando',
      orderNumberPrefix: 'Pedido',
      multiCurrencyNote: 'Cada moeda (COP, MXN, USD, EUR) é liquidada separadamente.',
    },
    feed: {
      eyebrow: 'Comunidade musical aberta · 100% Gratuito',
      title: 'Feed / Reels Musicais',
      subtitle:
        'Publique reels, músicas, demos, freestyles e instrumentais gratuitamente. Liberado para compradores, vendedores e artistas sem plano pago.',
      freeBadge: 'Publicação gratuita · Sem planos pagos',
      createPost: 'Criar publicação',
      savedShortcut: 'Salvos',
      tabAll: 'Todos',
      tabReels: 'Reels / Vídeo',
      tabAudio: 'Música e Demos',
      tabFollowing: 'Seguindo',
      emptyTitle: 'Nenhuma publicação ainda',
      emptyDesc: 'Seja o primeiro a enviar um reel vertical, música ou prévia gratuita.',
      emptyFollowingDesc:
        'Siga criadores para ver suas publicações aqui ou entre na sua conta.',
      loadMore: 'Carregar mais publicações',
      loadingMore: 'Carregando publicações...',
      like: 'Curtir',
      comments: 'Comentários',
      share: 'Compartilhar',
      save: 'Salvar',
      saved: 'Salvo',
      report: 'Denunciar',
      edit: 'Editar',
      delete: 'Excluir',
      confirmDelete: 'Confirmar exclusão',
      reply: 'Responder',
      writeComment: 'Escreva um comentário...',
      sendComment: 'Comentar',
      linkCopied: 'Link da publicação copiado',
      composerTitle: 'Criar publicação gratuita',
      composerSubtitle:
        'Envie um vídeo curto (Reel) ou música/demo gratuitamente. Sem necessidade de assinatura.',
      mediaTypeVideo: 'Vídeo / Reel',
      mediaTypeAudio: 'Música / Áudio',
      selectMediaFile: 'Selecionar arquivo',
      selectCoverFile: 'Capa opcional (JPG, PNG, WebP)',
      titleLabel: 'Título (opcional)',
      titlePlaceholder: 'Ex.: Demo Trap Noturno · Prévia',
      categoryLabel: 'Categoria musical',
      descriptionLabel: 'Descrição',
      descriptionPlaceholder: 'Conte sobre sua música, estilo, créditos ou sessão...',
      previewLabel: 'Pré-visualização antes de publicar',
      publish: 'Publicar agora',
      publishing: 'Enviando e publicando...',
      limitsNote:
        'Gratuito para todas as contas: Vídeo / Reel (MP4, WebM, MOV) até 5 minutos com conversão automática para MP4 (H.264 + AAC) em alta qualidade · Fotos nítidas (JPG, PNG, WebP) · Áudio (MP3, WAV, OGG, M4A, AAC).',
      savedTitle: 'Publicações salvas',
      savedSubtitle: 'Coleção privada visível apenas na sua conta.',
      savedEmptyTitle: 'Nenhuma publicação salva',
      savedEmptyDesc: 'Salve vídeos, músicas ou demos no Feed / Reels para acessar aqui.',
      backToFeed: 'Voltar ao Feed / Reels',
      notificationsTitle: 'Notificações',
      markAllRead: 'Marcar todas como lidas',
      notificationsEmpty: 'Você ainda não tem notificações recentes.',
    },
    security: {
      sectionTitle: 'Segurança da conta e verificação em duas etapas',
      sectionSubtitle: 'Gerencie e-mail verificado, telefone SMS, senha, sessões ativas e 2FA.',
      twoFactorTitle: 'Verificação em duas etapas (2FA)',
      twoFactorEnabled: 'Proteção 2FA ativa',
      twoFactorDisabled: '2FA opcional desativado',
      sessionsRevoked: 'Todas as outras sessões foram encerradas.',
    },
    recovery: {
      forgotPassword: 'Esqueceu sua senha?',
      title: 'Recuperar acesso à sua conta',
      emailChannel: 'E-mail',
      smsChannel: 'Telefone / SMS',
      altChannel: 'Sem acesso a e-mail ou telefone',
    },
  },
};

export function getTranslations(lang: LanguageCode): Translations {
  return DICTIONARIES[lang] || DICTIONARIES.es;
}
