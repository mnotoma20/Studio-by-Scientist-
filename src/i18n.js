// Menu translations for the control window. English is the source language: the HTML stays English and this
// file swaps visible text (and placeholder/title attributes) when a language other than English is picked in
// Settings > Appearance. Anything not listed here simply stays English, so a missing translation is never blank.
//
// Row format: [English, Español, Français, Português]. To add a language, add a column and a name in LANGS.
// Matching ignores leading/trailing symbols and emoji ("🎵 Songs", "Boost:", "Loading library...").
(function () {
  const LANGS = { en: 'English', es: 'Español', fr: 'Français', pt: 'Português' };
  const COL = { es: 1, fr: 2, pt: 3 };

  const ROWS = [
    // navigation
    ['CONTENT', 'CONTENIDO', 'CONTENU', 'CONTEÚDO'],
    ['DESIGN', 'DISEÑO', 'DESIGN', 'DESIGN'],
    ['TOOLS', 'HERRAMIENTAS', 'OUTILS', 'FERRAMENTAS'],
    ['Bible', 'Biblia', 'Bible', 'Bíblia'],
    ['Songs', 'Canciones', 'Chants', 'Músicas'],
    ['Announcements', 'Anuncios', 'Annonces', 'Avisos'],
    ['Slides', 'Diapositivas', 'Diapositives', 'Slides'],
    ['Themes', 'Temas', 'Thèmes', 'Temas'],
    ['Backgrounds', 'Fondos', 'Arrière-plans', 'Fundos'],
    ['Schedule', 'Programa', 'Programme', 'Programação'],
    ['Settings', 'Ajustes', 'Paramètres', 'Configurações'],
    ['Screens', 'Pantallas', 'Écrans', 'Telas'],
    ['Videos', 'Videos', 'Vidéos', 'Vídeos'],
    ['Schedules', 'Programas', 'Programmes', 'Programações'],
    ['Sermon Notes', 'Notas del sermón', 'Notes de prédication', 'Notas do sermão'],
    ['AI Sermon Notes', 'Notas del sermón con IA', 'Notes de prédication IA', 'Notas do sermão com IA'],
    // common buttons
    ['Go Live', 'Pasar en vivo', 'Passer en direct', 'Ir ao vivo'],
    ['GO LIVE', 'PASAR EN VIVO', 'PASSER EN DIRECT', 'IR AO VIVO'],
    ['Clear', 'Limpiar', 'Effacer', 'Limpar'],
    ['Clear Screen', 'Limpiar pantalla', "Effacer l'écran", 'Limpar tela'],
    ['Cancel', 'Cancelar', 'Annuler', 'Cancelar'],
    ['Save', 'Guardar', 'Enregistrer', 'Salvar'],
    ['Delete', 'Eliminar', 'Supprimer', 'Excluir'],
    ['Add', 'Añadir', 'Ajouter', 'Adicionar'],
    ['Remove', 'Quitar', 'Retirer', 'Remover'],
    ['Done', 'Listo', 'Terminé', 'Concluído'],
    ['Create', 'Crear', 'Créer', 'Criar'],
    ['Refresh', 'Actualizar', 'Actualiser', 'Atualizar'],
    ['Preview', 'Vista previa', 'Aperçu', 'Pré-visualização'],
    ['Live Preview', 'Vista previa en vivo', 'Aperçu en direct', 'Pré-visualização ao vivo'],
    ['Slide Preview', 'Vista previa de la diapositiva', 'Aperçu de la diapositive', 'Pré-visualização do slide'],
    ['Display', 'Mostrar', 'Afficher', 'Exibir'],
    ['Display on Projector', 'Mostrar en el proyector', 'Afficher sur le projecteur', 'Exibir no projetor'],
    ['Display on Screen', 'Mostrar en pantalla', "Afficher à l'écran", 'Exibir na tela'],
    ['Display Lyrics', 'Mostrar letra', 'Afficher les paroles', 'Exibir letra'],
    ['Display Title Slide', 'Mostrar diapositiva de título', 'Afficher la diapositive de titre', 'Exibir slide de título'],
    ['Add to Schedule', 'Añadir al programa', 'Ajouter au programme', 'Adicionar à programação'],
    ['Add All to Schedule', 'Añadir todo al programa', 'Tout ajouter au programme', 'Adicionar tudo à programação'],
    ['Add Schedule Item', 'Añadir elemento al programa', 'Ajouter un élément au programme', 'Adicionar item à programação'],
    ['Add Item', 'Añadir elemento', 'Ajouter un élément', 'Adicionar item'],
    ['Add Page', 'Añadir página', 'Ajouter une page', 'Adicionar página'],
    ['Add videos', 'Añadir videos', 'Ajouter des vidéos', 'Adicionar vídeos'],
    ['New', 'Nuevo', 'Nouveau', 'Novo'],
    ['NEW', 'NUEVO', 'NOUVEAU', 'NOVO'],
    ['New Schedule', 'Nuevo programa', 'Nouveau programme', 'Nova programação'],
    ['New Blank Deck', 'Nueva presentación en blanco', 'Nouvelle présentation vierge', 'Nova apresentação em branco'],
    ['Library', 'Biblioteca', 'Bibliothèque', 'Biblioteca'],
    ['Import', 'Importar', 'Importer', 'Importar'],
    ['Search', 'Buscar', 'Rechercher', 'Pesquisar'],
    ['Suggest', 'Sugerir', 'Suggérer', 'Sugerir'],
    ['Actions', 'Acciones', 'Actions', 'Ações'],
    ['Quick Actions', 'Acciones rápidas', 'Actions rapides', 'Ações rápidas'],
    ['Upload', 'Subir', 'Téléverser', 'Enviar'],
    ['Upload Logo', 'Subir logotipo', 'Téléverser le logo', 'Enviar logo'],
    ['Set as Logo', 'Usar como logotipo', 'Définir comme logo', 'Definir como logo'],
    ['Use as Background', 'Usar como fondo', "Utiliser comme arrière-plan", 'Usar como fundo'],
    ['Apply Theme', 'Aplicar tema', 'Appliquer le thème', 'Aplicar tema'],
    ['Copy Text', 'Copiar texto', 'Copier le texte', 'Copiar texto'],
    ['Multi-select', 'Selección múltiple', 'Sélection multiple', 'Seleção múltipla'],
    ['Reset to default', 'Restablecer valores', 'Rétablir par défaut', 'Restaurar padrão'],
    ['Dismiss', 'Descartar', 'Ignorer', 'Dispensar'],
    ['Maybe later', 'Quizás más tarde', 'Peut-être plus tard', 'Talvez mais tarde'],
    ['Install & Restart', 'Instalar y reiniciar', 'Installer et redémarrer', 'Instalar e reiniciar'],
    ['Check for Updates', 'Buscar actualizaciones', 'Rechercher des mises à jour', 'Verificar atualizações'],
    ['Checking', 'Comprobando', 'Vérification', 'Verificando'],
    ['Pause', 'Pausa', 'Pause', 'Pausar'],
    ['Stop', 'Detener', 'Arrêter', 'Parar'],
    ['Restart', 'Reiniciar', 'Recommencer', 'Reiniciar'],
    ['Loop', 'Repetir', 'Boucle', 'Repetir'],
    ['Up Next', 'Siguiente', 'À suivre', 'A seguir'],
    ['Next + Display', 'Siguiente + mostrar', 'Suivant + afficher', 'Próximo + exibir'],
    // item types
    ['Bible Verse', 'Versículo bíblico', 'Verset biblique', 'Versículo bíblico'],
    ['Song', 'Canción', 'Chant', 'Música'],
    ['Prayer', 'Oración', 'Prière', 'Oração'],
    ['Announcement', 'Anuncio', 'Annonce', 'Aviso'],
    ['Custom', 'Personalizado', 'Personnalisé', 'Personalizado'],
    ['Background', 'Fondo', 'Arrière-plan', 'Fundo'],
    ['Logo', 'Logotipo', 'Logo', 'Logo'],
    ['Scripture', 'Pasaje bíblico', 'Écriture', 'Escritura'],
    ['Add Scripture', 'Añadir pasaje', 'Ajouter un passage', 'Adicionar passagem'],
    ['Scripture / Topic', 'Pasaje / Tema', 'Écriture / Sujet', 'Escritura / Tema'],
    ['Scripture Reference (e.g. John 3:16)', 'Referencia bíblica (p. ej., Juan 3:16)', 'Référence biblique (p. ex. Jean 3:16)', 'Referência bíblica (ex.: João 3:16)'],
    ['Slide Deck', 'Presentación', 'Présentation', 'Apresentação'],
    ['Image', 'Imagen', 'Image', 'Imagem'],
    ['Text', 'Texto', 'Texte', 'Texto'],
    ['Books', 'Libros', 'Livres', 'Livros'],
    // empty states / hints
    ['Select a book', 'Selecciona un libro', 'Sélectionnez un livre', 'Selecione um livro'],
    ['Select a book to start browsing', 'Selecciona un libro para empezar', 'Sélectionnez un livre pour commencer', 'Selecione um livro para começar'],
    ['Click a verse to preview', 'Haz clic en un versículo para previsualizarlo', "Cliquez sur un verset pour l'aperçu", 'Clique em um versículo para pré-visualizar'],
    ['Click a section to preview', 'Haz clic en una sección para previsualizarla', "Cliquez sur une section pour l'aperçu", 'Clique em uma seção para pré-visualizar'],
    ['Select a song or create a new one', 'Selecciona una canción o crea una nueva', 'Sélectionnez un chant ou créez-en un', 'Selecione uma música ou crie uma nova'],
    ['Select a schedule or create a new one', 'Selecciona un programa o crea uno nuevo', 'Sélectionnez un programme ou créez-en un', 'Selecione uma programação ou crie uma nova'],
    ['Select a theme or create a new one', 'Selecciona un tema o crea uno nuevo', 'Sélectionnez un thème ou créez-en un', 'Selecione um tema ou crie um novo'],
    ['Select a background to preview', 'Selecciona un fondo para previsualizar', "Sélectionnez un arrière-plan pour l'aperçu", 'Selecione um fundo para pré-visualizar'],
    ['No item selected', 'Ningún elemento seleccionado', 'Aucun élément sélectionné', 'Nenhum item selecionado'],
    ['Select an item type above', 'Selecciona un tipo de elemento arriba', "Sélectionnez un type d'élément ci-dessus", 'Selecione um tipo de item acima'],
    ['Select a type and fill in the form', 'Selecciona un tipo y completa el formulario', 'Sélectionnez un type et remplissez le formulaire', 'Selecione um tipo e preencha o formulário'],
    ['Search for a song to preview and import', 'Busca una canción para previsualizar e importar', 'Recherchez un chant à prévisualiser et importer', 'Busque uma música para pré-visualizar e importar'],
    ['Loading library', 'Cargando biblioteca', 'Chargement de la bibliothèque', 'Carregando biblioteca'],
    ['Detecting connected displays', 'Detectando pantallas conectadas', 'Détection des écrans connectés', 'Detectando telas conectadas'],
    ['Updates live as you type', 'Se actualiza mientras escribes', 'Mise à jour en direct pendant la saisie', 'Atualiza enquanto você digita'],
    ['No slide decks yet — create one to get started', 'Aún no hay presentaciones: crea una para empezar', 'Aucune présentation pour le moment : créez-en une', 'Ainda não há apresentações: crie uma para começar'],
    ['Remember for this schedule item', 'Recordar para este elemento del programa', 'Mémoriser pour cet élément du programme', 'Lembrar para este item da programação'],
    // live mode
    ['Live Mode', 'Modo en vivo', 'Mode direct', 'Modo ao vivo'],
    ['Live Voice Detection', 'Detección de voz en vivo', 'Détection vocale en direct', 'Detecção de voz ao vivo'],
    ['Listening for scripture', 'Escuchando pasajes bíblicos', "À l'écoute des passages bibliques", 'Ouvindo passagens bíblicas'],
    ['Click mic to start listening', 'Haz clic en el micrófono para empezar a escuchar', 'Cliquez sur le micro pour écouter', 'Clique no microfone para começar a ouvir'],
    ['LIVE TRANSCRIPT', 'TRANSCRIPCIÓN EN VIVO', 'TRANSCRIPTION EN DIRECT', 'TRANSCRIÇÃO AO VIVO'],
    ['NOW ON PROJECTOR', 'AHORA EN EL PROYECTOR', 'ACTUELLEMENT AU PROJECTEUR', 'AGORA NO PROJETOR'],
    ['On screen now', 'En pantalla ahora', "À l'écran maintenant", 'Na tela agora'],
    ['Auto-advance', 'Avance automático', 'Avance automatique', 'Avanço automático'],
    ['Audio Input', 'Entrada de audio', 'Entrée audio', 'Entrada de áudio'],
    ['Default Microphone', 'Micrófono predeterminado', 'Microphone par défaut', 'Microfone padrão'],
    ['Boost', 'Ganancia', 'Gain', 'Ganho'],
    // settings
    ['Appearance', 'Apariencia', 'Apparence', 'Aparência'],
    ['Account', 'Cuenta', 'Compte', 'Conta'],
    ['Subscription', 'Suscripción', 'Abonnement', 'Assinatura'],
    ['Legal', 'Legal', 'Mentions légales', 'Legal'],
    ['Help & Tours', 'Ayuda y recorridos', 'Aide et visites guidées', 'Ajuda e tours'],
    ['Shortcuts', 'Atajos', 'Raccourcis', 'Atalhos'],
    ['Phone Remote', 'Control desde el teléfono', 'Télécommande téléphone', 'Controle pelo celular'],
    ['Turn on phone remote', 'Activar el control desde el teléfono', 'Activer la télécommande téléphone', 'Ativar o controle pelo celular'],
    ['Sign Out', 'Cerrar sesión', 'Se déconnecter', 'Sair'],
    ['Save Appearance', 'Guardar apariencia', "Enregistrer l'apparence", 'Salvar aparência'],
    ['Save Defaults', 'Guardar valores predeterminados', 'Enregistrer les valeurs par défaut', 'Salvar padrões'],
    ['Save Profile', 'Guardar perfil', 'Enregistrer le profil', 'Salvar perfil'],
    ['Save Password', 'Guardar contraseña', 'Enregistrer le mot de passe', 'Salvar senha'],
    ['Save Deck', 'Guardar presentación', 'Enregistrer la présentation', 'Salvar apresentação'],
    ['Save Notes', 'Guardar notas', 'Enregistrer les notes', 'Salvar notas'],
    ['Change Password', 'Cambiar contraseña', 'Changer le mot de passe', 'Alterar senha'],
    ['New Password', 'Contraseña nueva', 'Nouveau mot de passe', 'Nova senha'],
    ['Confirm Password', 'Confirmar contraseña', 'Confirmer le mot de passe', 'Confirmar senha'],
    ['Email', 'Correo electrónico', 'E-mail', 'E-mail'],
    ['Church Name', 'Nombre de la iglesia', "Nom de l'église", 'Nome da igreja'],
    ['Pastor Name', 'Nombre del pastor', 'Nom du pasteur', 'Nome do pastor'],
    ['Church Profile', 'Perfil de la iglesia', "Profil de l'église", 'Perfil da igreja'],
    ['Church Logo', 'Logotipo de la iglesia', "Logo de l'église", 'Logo da igreja'],
    ['City / Location', 'Ciudad / Ubicación', 'Ville / Lieu', 'Cidade / Local'],
    ['Denomination', 'Denominación', 'Dénomination', 'Denominação'],
    ['Congregation Size', 'Tamaño de la congregación', 'Taille de la congrégation', 'Tamanho da congregação'],
    ['Service Defaults', 'Valores del servicio', 'Paramètres du culte', 'Padrões do culto'],
    ['Default Service Type', 'Tipo de servicio predeterminado', 'Type de culte par défaut', 'Tipo de culto padrão'],
    ['Projector Font Size', 'Tamaño de letra del proyector', 'Taille de police du projecteur', 'Tamanho da fonte do projetor'],
    ['Font Size', 'Tamaño de letra', 'Taille de police', 'Tamanho da fonte'],
    ['Font size', 'Tamaño de letra', 'Taille de police', 'Tamanho da fonte'],
    ['Logo Watermark Position', 'Posición de la marca de agua del logotipo', 'Position du filigrane du logo', "Posição da marca d'água do logo"],
    ['Where the logo appears on the projector screen', 'Dónde aparece el logotipo en la pantalla del proyector', "Où le logo apparaît sur l'écran du projecteur", 'Onde o logo aparece na tela do projetor'],
    ['Countdown Timer Position', 'Posición del temporizador', 'Position du minuteur', 'Posição do cronômetro'],
    ['Timer Mode', 'Modo del temporizador', 'Mode du minuteur', 'Modo do cronômetro'],
    ['Set Timer', 'Ajustar temporizador', 'Régler le minuteur', 'Definir cronômetro'],
    ['Default Prayer Timer (minutes)', 'Temporizador de oración predeterminado (minutos)', 'Minuteur de prière par défaut (minutes)', 'Cronômetro de oração padrão (minutos)'],
    ['minutes', 'minutos', 'minutes', 'minutos'],
    ['Show Song Name & Author', 'Mostrar nombre y autor de la canción', "Afficher le titre et l'auteur du chant", 'Exibir nome e autor da música'],
    ['Show Song Name', 'Mostrar nombre de la canción', 'Afficher le titre du chant', 'Exibir nome da música'],
    ['Show a Second Language on Screen', 'Mostrar un segundo idioma en pantalla', 'Afficher une deuxième langue à l’écran', 'Exibir um segundo idioma na tela'],
    ['Turn on', 'Activar', 'Activer', 'Ativar'],
    ['Menu Language', 'Idioma del menú', 'Langue du menu', 'Idioma do menu'],
    ['Sunday Service', 'Servicio dominical', 'Culte du dimanche', 'Culto de domingo'],
    ['Wednesday Service', 'Servicio del miércoles', 'Culte du mercredi', 'Culto de quarta-feira'],
    ['Youth Service', 'Servicio de jóvenes', 'Culte de jeunesse', 'Culto de jovens'],
    ['Prayer Meeting', 'Reunión de oración', 'Réunion de prière', 'Reunião de oração'],
    ['Special Service', 'Servicio especial', 'Culte spécial', 'Culto especial'],
    ['Privacy Policy', 'Política de privacidad', 'Politique de confidentialité', 'Política de privacidade'],
    ['Terms of Service', 'Términos del servicio', "Conditions d'utilisation", 'Termos de serviço'],
    ['Free Plan', 'Plan gratuito', 'Forfait gratuit', 'Plano gratuito'],
    ['Upgrade to Pro', 'Mejorar a Pro', 'Passer à Pro', 'Fazer upgrade para Pro'],
    ['Upgrade to Studio', 'Mejorar a Studio', 'Passer à Studio', 'Fazer upgrade para Studio'],
    ['Annual', 'Anual', 'Annuel', 'Anual'],
    ['Monthly', 'Mensual', 'Mensuel', 'Mensal'],
    ['Replay Welcome Tour', 'Repetir el recorrido de bienvenida', 'Revoir la visite de bienvenue', 'Repetir o tour de boas-vindas'],
    // library / song / deck
    ['Song Library', 'Biblioteca de canciones', 'Bibliothèque de chants', 'Biblioteca de músicas'],
    ['Import Song from Internet', 'Importar canción de Internet', 'Importer un chant depuis Internet', 'Importar música da Internet'],
    ['Save to Library', 'Guardar en la biblioteca', 'Enregistrer dans la bibliothèque', 'Salvar na biblioteca'],
    ['Templates', 'Plantillas', 'Modèles', 'Modelos'],
    ['Created Decks', 'Presentaciones creadas', 'Présentations créées', 'Apresentações criadas'],
    ['Ready-Made Templates', 'Plantillas listas', "Modèles prêts à l'emploi", 'Modelos prontos'],
    ['PowerPoint Slides', 'Diapositivas de PowerPoint', 'Diapositives PowerPoint', 'Slides do PowerPoint'],
    ['Position & size', 'Posición y tamaño', 'Position et taille', 'Posição e tamanho'],
    ['POSITION', 'POSICIÓN', 'POSITION', 'POSIÇÃO'],
    ['Prep Mode', 'Modo de preparación', 'Mode préparation', 'Modo de preparação'],
    ['Your videos', 'Tus videos', 'Vos vidéos', 'Seus vídeos'],
    ['Generate Sermon Notes', 'Generar notas del sermón', 'Générer les notes de prédication', 'Gerar notas do sermão'],
    ['Service Recap', 'Resumen del servicio', 'Résumé du culte', 'Resumo do culto'],
    ['Generate Recap', 'Generar resumen', 'Générer le résumé', 'Gerar resumo'],
    ['Next', 'Siguiente', 'Suivant', 'Próximo'],
    ['Skip', 'Omitir', 'Passer', 'Pular'],
    ['Lower Third', 'Tercio inferior', 'Bandeau', 'Terço inferior'],
    ['Old Testament', 'Antiguo Testamento', 'Ancien Testament', 'Antigo Testamento'],
    ['OLD TESTAMENT', 'ANTIGUO TESTAMENTO', 'ANCIEN TESTAMENT', 'ANTIGO TESTAMENTO'],
    ['New Testament', 'Nuevo Testamento', 'Nouveau Testament', 'Novo Testamento'],
    ['NEW TESTAMENT', 'NUEVO TESTAMENTO', 'NOUVEAU TESTAMENT', 'NOVO TESTAMENTO'],
    ['Search songs', 'Buscar canciones', 'Rechercher des chants', 'Pesquisar músicas'],
    ['Search decks', 'Buscar presentaciones', 'Rechercher des présentations', 'Pesquisar apresentações'],
    ['Untitled Deck', 'Presentación sin título', 'Présentation sans titre', 'Apresentação sem título'],
  ];

  const dict = { es: new Map(), fr: new Map(), pt: new Map() };
  for (const row of ROWS) for (const code of Object.keys(COL)) dict[code].set(row[0], row[COL[code]]);

  let lang = 'en';
  const originals = new WeakMap();   // text node -> { src (English), out (what we wrote) }
  const attrOriginals = new WeakMap(); // element -> Map(attr -> { src, out })
  let observer = null;
  let busy = false;

  // "🎵 Songs" -> ["🎵 ", "Songs", ""],  "Boost:" -> ["", "Boost", ":"]
  const parts = (s) => {
    const m = /^([^\p{L}\p{N}]*)([\s\S]*?)([^\p{L}\p{N}]*)$/u.exec(s);
    return m ? [m[1], m[2], m[3]] : ['', s, ''];
  };
  function translateString(s) {
    const d = dict[lang];
    if (!d) return null;
    const lead = /^\s*/.exec(s)[0], trail = /\s*$/.exec(s)[0];
    const core = s.trim();
    if (!core) return null;
    const [pre, mid, post] = parts(core);
    const hit = d.get(mid) || d.get(core);
    if (!hit) return null;
    return d.get(core) ? lead + hit + trail : lead + pre + hit + post + trail;
  }

  // For every node/attribute we changed we remember { src: its English text, out: what we wrote }. If the current
  // text still equals `out`, `src` is the English original. Otherwise code has written new text since, and that
  // new text is the English source.
  function sourceOf(store, key, cur) {
    const prev = store.get(key);
    return prev !== undefined && cur === prev.out ? prev.src : cur;
  }

  function translateTextNode(node) {
    const parent = node.parentNode;
    if (!parent || /^(SCRIPT|STYLE|TEXTAREA)$/.test(parent.nodeName)) return;
    const cur = node.nodeValue;
    const src = sourceOf(originals, node, cur);
    if (lang === 'en') {
      if (originals.has(node)) { originals.delete(node); if (cur !== src) node.nodeValue = src; }
      return;
    }
    const out = translateString(src);
    if (out === null) { originals.delete(node); if (cur !== src) node.nodeValue = src; return; }
    originals.set(node, { src, out });
    if (out !== cur) node.nodeValue = out;
  }

  function translateAttrs(el) {
    if (!el.hasAttribute) return;
    for (const attr of ['placeholder', 'title']) {
      if (!el.hasAttribute(attr)) continue;
      let store = attrOriginals.get(el);
      if (!store) { store = new Map(); attrOriginals.set(el, store); }
      const cur = el.getAttribute(attr);
      const src = sourceOf(store, attr, cur);
      if (lang === 'en') { if (store.has(attr)) { store.delete(attr); if (cur !== src) el.setAttribute(attr, src); } continue; }
      const out = translateString(src);
      if (out === null) { store.delete(attr); if (cur !== src) el.setAttribute(attr, src); continue; }
      store.set(attr, { src, out });
      if (out !== cur) el.setAttribute(attr, out);
    }
  }

  function walk(root) {
    busy = true;
    try {
      const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let n;
      while ((n = tw.nextNode())) translateTextNode(n);
      if (root.nodeType === 1) {
        translateAttrs(root);
        root.querySelectorAll('[placeholder],[title]').forEach(translateAttrs);
      }
    } finally { busy = false; }
  }

  function startObserver() {
    if (observer || !document.body) return;
    observer = new MutationObserver((muts) => {
      if (busy || lang === 'en') return;
      busy = true;
      try {
        for (const m of muts) {
          if (m.type === 'characterData') translateTextNode(m.target);
          else if (m.type === 'childList') m.addedNodes.forEach((a) => {
            if (a.nodeType === 3) translateTextNode(a);
            else if (a.nodeType === 1) { busy = false; walk(a); busy = true; }
          });
        }
      } finally { busy = false; }
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  }

  function setLang(code) {
    if (!LANGS[code]) code = 'en';
    lang = code;
    try { localStorage.setItem('uiLang', code); } catch (_) {}
    document.documentElement.lang = code;
    if (document.body) { walk(document.body); startObserver(); }
  }

  function init() {
    let saved = 'en';
    try { saved = localStorage.getItem('uiLang') || 'en'; } catch (_) {}
    if (saved !== 'en') setLang(saved); else document.documentElement.lang = 'en';
  }

  window.StudioI18n = { setLang, getLang: () => lang, LANGS };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
