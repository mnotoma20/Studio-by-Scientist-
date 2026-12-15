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
    ['Live Mode & Sermons', 'Modo en vivo y sermones', 'Mode direct et prédications', 'Modo ao vivo e sermões'],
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
    // appearance: Aurora / Classic look
    ['Look', 'Aspecto', 'Apparence', 'Aparência'],
    ['Aurora (new)', 'Aurora (nuevo)', 'Aurora (nouveau)', 'Aurora (novo)'],
    ['Classic', 'Clásico', 'Classique', 'Clássico'],
    ['Changes only how this window looks. The projector is not affected.', 'Solo cambia el aspecto de esta ventana. El proyector no se ve afectado.', "Change seulement l'apparence de cette fenêtre. Le projecteur n'est pas modifié.", 'Muda apenas a aparência desta janela. O projetor não é afetado.'],
    // settings, AI, import and misc screens
    ["Drag the box to move it and drag its handles to resize. The projector updates as you go. The text fits inside the box", "Arrastra el cuadro para moverlo y sus esquinas para cambiar el tamaño. El proyector se actualiza al instante. El texto se ajusta dentro del cuadro", "Faites glisser le cadre pour le déplacer et ses poignées pour le redimensionner. Le projecteur se met à jour en direct. Le texte s'adapte à l'intérieur du cadre", "Arraste a caixa para movê-la e as alças para redimensionar. O projetor atualiza na hora. O texto se ajusta dentro da caixa"],
    ["Fill screen", "Pantalla completa", "Plein écran", "Tela cheia"],
    ["A new version is available — downloading", "Hay una nueva versión disponible — descargando", "Une nouvelle version est disponible — téléchargement", "Há uma nova versão disponível — baixando"],
    ["Tap to return", "Toca para volver", "Appuyez pour revenir", "Toque para voltar"],
    ["Sort: Order", "Orden: Normal", "Tri : Ordre", "Ordem: Normal"],
    ["Sort: Length", "Orden: Longitud", "Tri : Longueur", "Ordem: Tamanho"],
    ["☐ Multi-select", "Selección múltiple", "Sélection multiple", "Seleção múltipla"],
    ["Select 2+ verses to display together", "Selecciona 2 o más versículos para mostrarlos juntos", "Sélectionnez 2 versets ou plus à afficher ensemble", "Selecione 2 ou mais versículos para exibi-los juntos"],
    ["LYRICS SIZE", "TAMAÑO DE LA LETRA", "TAILLE DES PAROLES", "TAMANHO DA LETRA"],
    ["PowerPoint Imports", "Importaciones de PowerPoint", "Imports PowerPoint", "Importações do PowerPoint"],
    ["Pick one — a full designed deck drops into the editor, swap the text", "Elige una — una presentación completa llega al editor, solo cambia el texto", "Choisissez-en un — une présentation complète arrive dans l'éditeur, changez le texte", "Escolha um — uma apresentação completa vai para o editor, é só trocar o texto"],
    ["Import PPTX", "Importar PPTX", "Importer un PPTX", "Importar PPTX"],
    ["Import a .pptx file — click any slide to display it", "Importa un archivo .pptx — haz clic en una diapositiva para mostrarla", "Importez un fichier .pptx — cliquez sur une diapositive pour l'afficher", "Importe um arquivo .pptx — clique em um slide para exibi-lo"],
    ["All Themes", "Todos los temas", "Tous les thèmes", "Todos os temas"],
    ["Bible Themes", "Temas de Biblia", "Thèmes Bible", "Temas da Bíblia"],
    ["Songs Themes", "Temas de canciones", "Thèmes chants", "Temas de músicas"],
    ["Play a video file on the projector: announcements, testimonies, countdowns. Works with no internet. MP4 (H.264) is the safest format", "Reproduce un video en el proyector: anuncios, testimonios, cuentas regresivas. Funciona sin internet. MP4 (H.264) es el formato más seguro", "Lisez une vidéo sur le projecteur : annonces, témoignages, comptes à rebours. Fonctionne sans internet. MP4 (H.264) est le format le plus sûr", "Reproduza um vídeo no projetor: avisos, testemunhos, contagens regressivas. Funciona sem internet. MP4 (H.264) é o formato mais seguro"],
    ["Configure output screens and NDI streams", "Configura las pantallas de salida y las transmisiones NDI", "Configurez les écrans de sortie et les flux NDI", "Configure as telas de saída e as transmissões NDI"],
    ["NDI Output", "Salida NDI", "Sortie NDI", "Saída NDI"],
    ["NDI Input", "Entrada NDI", "Entrée NDI", "Entrada NDI"],
    ["Send Studio output as an NDI source — visible in vMix, OBS, Wirecast on the same network", "Envía la salida de Studio como fuente NDI — visible en vMix, OBS y Wirecast en la misma red", "Envoyez la sortie de Studio comme source NDI — visible dans vMix, OBS, Wirecast sur le même réseau", "Envie a saída do Studio como fonte NDI — visível no vMix, OBS e Wirecast na mesma rede"],
    ["⚠️ Captures display at 30fps — CPU intensive. Install NDI SDK from ndi.video first", "Captura la pantalla a 30 fps — usa mucho el procesador. Instala primero el SDK de NDI desde ndi.video", "Capture l'écran à 30 ips — gourmand en processeur. Installez d'abord le SDK NDI depuis ndi.video", "Captura a tela a 30 fps — usa muito o processador. Instale primeiro o SDK do NDI em ndi.video"],
    ["Start NDI Output", "Iniciar salida NDI", "Démarrer la sortie NDI", "Iniciar saída NDI"],
    ["Receive an NDI source (camera, vMix output) and display it as a background", "Recibe una fuente NDI (cámara, salida de vMix) y muéstrala como fondo", "Recevez une source NDI (caméra, sortie vMix) et affichez-la en arrière-plan", "Receba uma fonte NDI (câmera, saída do vMix) e exiba-a como fundo"],
    ["Select NDI source", "Seleccionar fuente NDI", "Sélectionner une source NDI", "Selecionar fonte NDI"],
    ["NDI source name", "Nombre de la fuente NDI", "Nom de la source NDI", "Nome da fonte NDI"],
    ["Refresh devices", "Actualizar dispositivos", "Actualiser les appareils", "Atualizar dispositivos"],
    ["Thickness", "Grosor", "Épaisseur", "Espessura"],
    ["Navigate", "Navegar", "Naviguer", "Navegar"],
    ["Rectangle", "Rectángulo", "Rectangle", "Retângulo"],
    ["Ellipse", "Elipse", "Ellipse", "Elipse"],
    ["Line", "Línea", "Ligne", "Linha"],
    ["Upgrade Required", "Se requiere mejorar el plan", "Mise à niveau requise", "Upgrade necessário"],
    ["Save 20%", "Ahorra 20%", "Économisez 20 %", "Economize 20%"],
    ["month", "mes", "mois", "mês"],
    ["Unlimited schedules", "Programas ilimitados", "Programmes illimités", "Programações ilimitadas"],
    ["AI voice detection (Live Mode)", "Detección de voz con IA (Modo en vivo)", "Détection vocale IA (Mode direct)", "Detecção de voz com IA (Modo ao vivo)"],
    ["AI sermon notes", "Notas del sermón con IA", "Notes de prédication IA", "Notas do sermão com IA"],
    ["PowerPoint import", "Importación de PowerPoint", "Import PowerPoint", "Importação do PowerPoint"],
    ["Slide Deck editor", "Editor de presentaciones", "Éditeur de présentations", "Editor de apresentações"],
    ["Multi-screen output", "Salida a varias pantallas", "Sortie multi-écran", "Saída para várias telas"],
    ["Priority support", "Soporte prioritario", "Support prioritaire", "Suporte prioritário"],
    ["Everything in Pro", "Todo lo de Pro", "Tout ce qui est dans Pro", "Tudo do Pro"],
    ["Premium song library", "Biblioteca de canciones premium", "Bibliothèque de chants premium", "Biblioteca de músicas premium"],
    ["Service intelligence reports", "Informes de inteligencia del servicio", "Rapports d'analyse du culte", "Relatórios de inteligência do culto"],
    ["Admin dashboard", "Panel de administración", "Tableau de bord administrateur", "Painel de administração"],
    ["Custom branding", "Marca personalizada", "Image de marque personnalisée", "Marca personalizada"],
    ["Dedicated support", "Soporte dedicado", "Support dédié", "Suporte dedicado"],
    ["auto-displays when you press CTRL+L during service", "se muestra solo al pulsar CTRL+L durante el servicio", "s'affiche automatiquement quand vous appuyez sur CTRL+L pendant le culte", "aparece automaticamente ao pressionar CTRL+L durante o culto"],
    ["Powered by Claude AI", "Con tecnología de Claude AI", "Propulsé par Claude AI", "Com tecnologia Claude AI"],
    ["Monthly Teaching", "Enseñanza mensual", "Enseignement mensuel", "Ensino mensal"],
    ["Upload your monthly teaching document (.txt, .docx) — pick a date below (defaults to today) and the AI will find that week's content", "Sube tu documento de enseñanza mensual (.txt, .docx), elige una fecha abajo (por defecto hoy) y la IA encontrará el contenido de esa semana", "Téléversez votre document d'enseignement mensuel (.txt, .docx), choisissez une date ci-dessous (aujourd'hui par défaut) et l'IA trouvera le contenu de cette semaine", "Envie seu documento de ensino mensal (.txt, .docx), escolha uma data abaixo (hoje por padrão) e a IA encontrará o conteúdo daquela semana"],
    ["Upload Document", "Subir documento", "Téléverser un document", "Enviar documento"],
    ["Extract Week", "Extraer semana", "Extraire la semaine", "Extrair semana"],
    ["Input type", "Tipo de entrada", "Type d'entrée", "Tipo de entrada"],
    ["Topic or Theme (e.g. Faith, Hope, Forgiveness)", "Tema (p. ej. Fe, Esperanza, Perdón)", "Sujet ou thème (ex. Foi, Espérance, Pardon)", "Tema (ex.: Fé, Esperança, Perdão)"],
    ["Sermon style", "Estilo del sermón", "Style de prédication", "Estilo do sermão"],
    ["Evangelical", "Evangélico", "Évangélique", "Evangélico"],
    ["Pentecostal / Charismatic", "Pentecostal / Carismático", "Pentecôtiste / Charismatique", "Pentecostal / Carismático"],
    ["Expository / Teaching", "Expositivo / Enseñanza", "Expositif / Enseignement", "Expositivo / Ensino"],
    ["Topical", "Temático", "Thématique", "Temático"],
    ["Generate Notes", "Generar notas", "Générer les notes", "Gerar notas"],
    ["Enter a scripture or topic and click Generate", "Escribe un pasaje o tema y haz clic en Generar", "Saisissez un passage ou un thème et cliquez sur Générer", "Digite uma passagem ou tema e clique em Gerar"],
    ["By series", "Por serie", "Par série", "Por série"],
    ["By month", "Por mes", "Par mois", "Por mês"],
    ["Listens for scripture references as the pastor speaks", "Escucha las citas bíblicas mientras el pastor habla", "Écoute les références bibliques pendant que le pasteur parle", "Escuta as referências bíblicas enquanto o pastor fala"],
    ["Suggest Mode", "Modo sugerencia", "Mode suggestion", "Modo sugestão"],
    ["When a scripture is detected, a confirmation banner appears. You click to display", "Cuando se detecta un pasaje, aparece un aviso de confirmación. Haces clic para mostrarlo", "Quand un passage est détecté, une bannière de confirmation apparaît. Vous cliquez pour l'afficher", "Quando uma passagem é detectada, aparece um aviso de confirmação. Você clica para exibir"],
    ["MANUAL OVERRIDE — SEARCH & DISPLAY", "CONTROL MANUAL — BUSCAR Y MOSTRAR", "MODE MANUEL — RECHERCHER ET AFFICHER", "CONTROLE MANUAL — BUSCAR E EXIBIR"],
    ["HEARD — SCRIPTURE MATCHES", "ESCUCHADO — PASAJES ENCONTRADOS", "ENTENDU — PASSAGES TROUVÉS", "OUVIDO — PASSAGENS ENCONTRADAS"],
    ["tap one to put it on screen", "toca uno para mostrarlo en pantalla", "touchez-en un pour l'afficher à l'écran", "toque em um para exibi-lo na tela"],
    ["SCRIPTURE DETECTED", "PASAJE DETECTADO", "PASSAGE DÉTECTÉ", "PASSAGEM DETECTADA"],
    ["READ-ALONG", "LECTURA GUIADA", "LECTURE SUIVIE", "LEITURA GUIADA"],
    ["words light up as they're spoken", "las palabras se iluminan al pronunciarse", "les mots s'illuminent au fur et à mesure", "as palavras se iluminam conforme são ditas"],
    ["Start listening to see the read-along", "Empieza a escuchar para ver la lectura guiada", "Lancez l'écoute pour voir la lecture suivie", "Comece a ouvir para ver a leitura guiada"],
    ["Transcript will appear here", "La transcripción aparecerá aquí", "La transcription apparaîtra ici", "A transcrição aparecerá aqui"],
    ["CHAPTER CONTEXT", "CONTEXTO DEL CAPÍTULO", "CONTEXTE DU CHAPITRE", "CONTEXTO DO CAPÍTULO"],
    ["After the service: summary, key points and a message ready to send to your church", "Después del servicio: resumen, puntos clave y un mensaje listo para enviar a tu iglesia", "Après le culte : résumé, points clés et un message prêt à envoyer à votre église", "Depois do culto: resumo, pontos principais e uma mensagem pronta para enviar à sua igreja"],
    ["RECENT DETECTIONS", "DETECCIONES RECIENTES", "DÉTECTIONS RÉCENTES", "DETECÇÕES RECENTES"],
    ["Manage your church profile and preferences", "Administra el perfil y las preferencias de tu iglesia", "Gérez le profil et les préférences de votre église", "Gerencie o perfil e as preferências da sua igreja"],
    ["Select denomination", "Selecciona la denominación", "Sélectionnez la dénomination", "Selecione a denominação"],
    ["Baptist", "Bautista", "Baptiste", "Batista"],
    ["Methodist", "Metodista", "Méthodiste", "Metodista"],
    ["Catholic", "Católica", "Catholique", "Católica"],
    ["Anglican / Episcopal", "Anglicana / Episcopal", "Anglicane / Épiscopalienne", "Anglicana / Episcopal"],
    ["Non-denominational", "Sin denominación", "Non confessionnelle", "Não denominacional"],
    ["Other", "Otra", "Autre", "Outra"],
    ["Select size", "Selecciona el tamaño", "Sélectionnez la taille", "Selecione o tamanho"],
    ["Small (under 100)", "Pequeña (menos de 100)", "Petite (moins de 100)", "Pequena (menos de 100)"],
    ["Medium (100–500)", "Mediana (100–500)", "Moyenne (100–500)", "Média (100–500)"],
    ["Megachurch (2000+)", "Megaiglesia (2000+)", "Méga-église (2000+)", "Megaigreja (2000+)"],
    ["Website (optional)", "Sitio web (opcional)", "Site web (facultatif)", "Site (opcional)"],
    ["Every tab has its own", "Cada pestaña tiene su propio botón", "Chaque onglet a son propre bouton", "Cada aba tem seu próprio botão"],
    ["button in the corner — click it any time for a quick walkthrough of that tab's controls", "en la esquina — haz clic en cualquier momento para un recorrido rápido por los controles de esa pestaña", "dans le coin — cliquez dessus à tout moment pour une visite rapide des commandes de cet onglet", "no canto — clique a qualquer momento para um tour rápido pelos controles dessa aba"],
    ["No logo", "Sin logotipo", "Pas de logo", "Sem logo"],
    ["PNG or JPG, recommended 512×512px", "PNG o JPG, recomendado 512×512 px", "PNG ou JPG, 512×512 px recommandé", "PNG ou JPG, recomendado 512×512 px"],
    ["Top Left", "Arriba a la izquierda", "En haut à gauche", "Superior esquerdo"],
    ["Top Right", "Arriba a la derecha", "En haut à droite", "Superior direito"],
    ["Bottom Left", "Abajo a la izquierda", "En bas à gauche", "Inferior esquerdo"],
    ["Bottom Right", "Abajo a la derecha", "En bas à droite", "Inferior direito"],
    ["The language of the buttons and menus in this window. (Bible text and lyrics are not changed.)", "El idioma de los botones y menús de esta ventana. (El texto bíblico y las letras no cambian.)", "La langue des boutons et des menus de cette fenêtre. (Le texte biblique et les paroles ne changent pas.)", "O idioma dos botões e menus desta janela. (O texto bíblico e as letras não mudam.)"],
    ["Bible verses show in your chosen translation and again, smaller, in a second language below it (for bilingual or translated services). Works offline", "Los versículos se muestran en la traducción elegida y, debajo, más pequeños, en un segundo idioma (para cultos bilingües o traducidos). Funciona sin internet", "Les versets s'affichent dans la traduction choisie puis, en plus petit, dans une deuxième langue en dessous (pour les cultes bilingues ou traduits). Fonctionne hors ligne", "Os versículos aparecem na tradução escolhida e, abaixo, menores, em um segundo idioma (para cultos bilíngues ou traduzidos). Funciona sem internet"],
    ["Auto-advance by default", "Avance automático por defecto", "Avance automatique par défaut", "Avanço automático por padrão"],
    ["Auto-advance to next verse when reading", "Avanzar automáticamente al siguiente versículo al leer", "Passer automatiquement au verset suivant pendant la lecture", "Avançar automaticamente para o próximo versículo durante a leitura"],
    ["How countdowns are set on schedule items", "Cómo se ajustan las cuentas regresivas en los elementos del programa", "Comment les comptes à rebours sont réglés sur les éléments du programme", "Como as contagens regressivas são definidas nos itens da programação"],
    ["Fixed Duration", "Duración fija", "Durée fixe", "Duração fixa"],
    ["Enter minutes (e.g. 5 min). Counts down from that amount every time", "Escribe los minutos (p. ej. 5 min). Siempre cuenta hacia atrás desde esa cantidad", "Saisissez des minutes (ex. 5 min). Le compte à rebours part toujours de cette durée", "Digite os minutos (ex.: 5 min). A contagem regressiva sempre parte desse valor"],
    ["Scheduled End Time", "Hora de finalización programada", "Heure de fin prévue", "Horário de término programado"],
    ["Enter the clock time the item ends (e.g. 7:10 AM). Countdown adjusts automatically if you run late", "Escribe la hora en que termina el elemento (p. ej. 7:10 AM). La cuenta regresiva se ajusta sola si te retrasas", "Saisissez l'heure de fin de l'élément (ex. 7:10). Le compte à rebours s'ajuste automatiquement si vous êtes en retard", "Digite o horário em que o item termina (ex.: 7:10). A contagem regressiva se ajusta sozinha se você atrasar"],
    ["Where the timer appears on the projector screen", "Dónde aparece el temporizador en la pantalla del proyector", "Où le minuteur apparaît sur l'écran du projecteur", "Onde o cronômetro aparece na tela do projetor"],
    ["AI Controls", "Controles de IA", "Paramètres IA", "Controles de IA"],
    ["Story Detection Confidence", "Confianza en la detección de historias", "Confiance de détection des récits", "Confiança na detecção de histórias"],
    ["Higher = fewer false detections. Lower = catches more stories but may misfire", "Más alto = menos falsas detecciones. Más bajo = detecta más historias pero puede equivocarse", "Plus haut = moins de fausses détections. Plus bas = détecte plus de récits mais peut se tromper", "Mais alto = menos falsas detecções. Mais baixo = detecta mais histórias, mas pode errar"],
    ["More detections", "Más detecciones", "Plus de détections", "Mais detecções"],
    ["Fewer false positives", "Menos falsos positivos", "Moins de faux positifs", "Menos falsos positivos"],
    ["Auto-advance Threshold", "Umbral de avance automático", "Seuil d'avance automatique", "Limite de avanço automático"],
    ["How far through a verse before auto-advancing to the next", "Cuánto del versículo debe leerse antes de pasar al siguiente", "Jusqu'où lire un verset avant de passer au suivant", "Quanto do versículo deve ser lido antes de avançar para o próximo"],
    ["Voice Detection Chunk Size", "Tamaño del fragmento de voz", "Taille des segments de détection vocale", "Tamanho do trecho de voz"],
    ["How often audio is sent to AI. Shorter = faster but costs more API calls", "Cada cuánto se envía audio a la IA. Más corto = más rápido pero cuesta más llamadas a la API", "Fréquence d'envoi de l'audio à l'IA. Plus court = plus rapide mais plus d'appels API", "Com que frequência o áudio é enviado à IA. Mais curto = mais rápido, mas custa mais chamadas de API"],
    ["Save AI Settings", "Guardar ajustes de IA", "Enregistrer les paramètres IA", "Salvar configurações de IA"],
    ["Control the screen from a phone: Next, Previous, Blank, Logo, start or stop AI listening, or type a verse. Turn it off when the service ends", "Controla la pantalla desde un teléfono: Siguiente, Anterior, En blanco, Logotipo, iniciar o detener la escucha de IA, o escribir un versículo. Apágalo al terminar el servicio", "Contrôlez l'écran depuis un téléphone : Suivant, Précédent, Écran noir, Logo, démarrer ou arrêter l'écoute IA, ou saisir un verset. Désactivez-le à la fin du culte", "Controle a tela pelo celular: Próximo, Anterior, Em branco, Logo, iniciar ou parar a escuta da IA, ou digitar um versículo. Desligue ao fim do culto"],
    ["Open your phone camera", "Abre la cámara de tu teléfono", "Ouvrez l'appareil photo de votre téléphone", "Abra a câmera do seu celular"],
    ["Point it at this code", "Apúntala a este código", "Pointez-le vers ce code", "Aponte para este código"],
    ["Tap the link that appears", "Toca el enlace que aparece", "Touchez le lien qui apparaît", "Toque no link que aparecer"],
    ["Works on any Wi-Fi or mobile data. Studio needs internet", "Funciona con cualquier Wi-Fi o datos móviles. Studio necesita internet", "Fonctionne avec n'importe quel Wi-Fi ou données mobiles. Studio a besoin d'internet", "Funciona com qualquer Wi-Fi ou dados móveis. O Studio precisa de internet"],
    ["Data Processing Agreement", "Acuerdo de procesamiento de datos", "Accord de traitement des données", "Acordo de processamento de dados"],
    ["Bible Translation Credits", "Créditos de las traducciones bíblicas", "Crédits des traductions bibliques", "Créditos das traduções bíblicas"],
    ["Move and resize the text on the projector", "Mueve y cambia el tamaño del texto en el proyector", "Déplacez et redimensionnez le texte sur le projecteur", "Mova e redimensione o texto no projetor"],
    ["Listening for scripture - click to go back to Live Mode", "Escuchando pasajes — haz clic para volver al Modo en vivo", "Écoute des passages — cliquez pour revenir au Mode direct", "Ouvindo passagens — clique para voltar ao Modo ao vivo"],
    ["How this tab works", "Cómo funciona esta pestaña", "Comment fonctionne cet onglet", "Como esta aba funciona"],
    ["jn 3:16 · psalm 23 · david and goliath", "jn 3:16 · salmo 23 · david y goliat", "jn 3:16 · psaume 23 · david et goliath", "jo 3:16 · salmo 23 · davi e golias"],
    ["Show as a lower-third banner instead of full screen — for compositing over a chroma key feed", "Mostrar como banner de tercio inferior en lugar de pantalla completa — para superponer sobre una señal de croma", "Afficher en bandeau au lieu du plein écran — pour l'incrustation sur un flux chroma key", "Exibir como faixa de terço inferior em vez de tela cheia — para sobrepor a um sinal de chroma key"],
    ["Bring songs over from ProPresenter (.pro, .pro6, .proBundle)", "Trae canciones desde ProPresenter (.pro, .pro6, .proBundle)", "Importez des chants depuis ProPresenter (.pro, .pro6, .proBundle)", "Traga músicas do ProPresenter (.pro, .pro6, .proBundle)"],
    ["Bring presentations over from ProPresenter (.pro, .pro6, .proBundle)", "Trae presentaciones desde ProPresenter (.pro, .pro6, .proBundle)", "Importez des présentations depuis ProPresenter (.pro, .pro6, .proBundle)", "Traga apresentações do ProPresenter (.pro, .pro6, .proBundle)"],
    ["Previous page", "Página anterior", "Page précédente", "Página anterior"],
    ["Display this page on the projector", "Mostrar esta página en el proyector", "Afficher cette page sur le projecteur", "Exibir esta página no projetor"],
    ["Next page", "Página siguiente", "Page suivante", "Próxima página"],
    ["e.g. John 3:16", "p. ej. Juan 3:16", "ex. Jean 3:16", "ex.: João 3:16"],
    ["e.g. Sunday Service", "p. ej. Servicio dominical", "ex. Culte du dimanche", "ex.: Culto de domingo"],
    ["e.g. Romans 8:28 or Hope in Trials", "p. ej. Romanos 8:28 o Esperanza en la prueba", "ex. Romains 8:28 ou L'espérance dans l'épreuve", "ex.: Romanos 8:28 ou Esperança nas provações"],
    ["Search title, scripture, series or notes", "Buscar título, pasaje, serie o notas", "Rechercher titre, passage, série ou notes", "Pesquisar título, passagem, série ou notas"],
    ["Auto raises a weak signal for you; pick a fixed level if the source is very quiet", "Auto amplifica una señal débil por ti; elige un nivel fijo si la fuente es muy baja", "Auto amplifie un signal faible pour vous ; choisissez un niveau fixe si la source est très faible", "Auto amplifica um sinal fraco para você; escolha um nível fixo se a fonte for muito baixa"],
    ["Min 8 characters", "Mínimo 8 caracteres", "8 caractères minimum", "Mínimo de 8 caracteres"],
    ["Repeat password", "Repite la contraseña", "Répétez le mot de passe", "Repita a senha"],
    ["Pastor John Doe", "Pastor Juan Pérez", "Pasteur Jean Dupont", "Pastor João Silva"],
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
    const core = s.trim().replace(/\s+/g, ' ');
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
