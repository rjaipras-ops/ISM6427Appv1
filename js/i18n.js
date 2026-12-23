// Spanish version of the site. English is the default; the choice is remembered on this device and
// can be set by link (?lang=es / ?lang=en).
//
// How it works: text the site writes itself (buttons, labels, headings, help) is translated as it
// appears on the page, by exact phrase (ES) or by pattern (PATTERNS, for text with numbers or names).
// Listing content from the MLS (descriptions, office names, addresses) and reviews written by users
// are not translated: they're shown exactly as provided (elements marked translate="no" are skipped,
// and only whole phrases in the dictionary are ever replaced).
// Admin pages stay in English.

const KEY = "itoured.lang";

function pickLang() {
  try {
    const q = new URLSearchParams(location.search).get("lang");
    if (q === "es" || q === "en") { localStorage.setItem(KEY, q); return q; }
    return localStorage.getItem(KEY) === "es" ? "es" : "en";
  } catch { return "en"; }
}
export const LANG = pickLang();
export const isEs = LANG === "es";
export const LOCALE = isEs ? "es-US" : "en-US";

export function setLang(lang) {
  try { localStorage.setItem(KEY, lang); } catch { /* private mode */ }
  const u = new URL(location.href);
  u.searchParams.delete("lang");
  // Going to the same address only jumps within the page when it ends in #/… (search, listings),
  // so reload in that case; otherwise drop ?lang= from the address as we reload.
  if (u.href === location.href) location.reload();
  else location.replace(u.toString());
}

/* ---------------- dictionary: English (exactly as on the page) -> Spanish ---------------- */
export const ES = {
  // My tours: the private tour journal (js/tours.js)
  "My tours": "Mis visitas",
  "Notes": "Notas",
  "Reviews": "Reseñas",
  "My tour notes": "Mis notas de la visita",
  "Undecided": "Sin decidir",
  "Shortlist": "Finalista",
  "Revisit": "Volver a ver",
  "Passed": "Descartada",
  "Private. Other iToured users can't see your notes.": "Privado. Otros usuarios de iToured no pueden ver sus notas.",
  "Private": "Privado",
  "What do you think?": "¿Qué le pareció?",
  "Why did you pass?": "¿Por qué la descartó?",
  "My rating": "Mi calificación",
  "My notes": "Mis notas",
  "Monthly cost": "Costo mensual",
  "Location": "Ubicación",
  "Condition": "Estado",
  "Layout": "Distribución",
  "Too small": "Muy pequeña",
  "Noise": "Ruido",
  "HOA rules": "Reglas de la HOA",
  "e.g. Loved the kitchen. The roof looks old. Traffic noise in the main bedroom.": "p. ej. Me encantó la cocina. El techo se ve viejo. Ruido de tráfico en la habitación principal.",
  "to keep your notes and see them on your other devices.": "para guardar sus notas y verlas en sus otros dispositivos.",
  "Sign in to keep your tour notes. They stay open behind this window.": "Entre para guardar sus notas. Siguen abiertas detrás de esta ventana.",
  "Remove": "Quitar",
  "Done": "Listo",
  "This browser couldn't save your note. Sign in to keep it.": "Este navegador no pudo guardar su nota. Entre para conservarla.",
  "Saved to My tours": "Guardado en Mis visitas",
  "Removed from My tours": "Quitada de Mis visitas",
  "Record a voice note": "Grabar una nota de voz",
  "Stop": "Detener",
  "Writing down what you said…": "Escribiendo lo que dijo…",
  "Try again with the same recording": "Reintentar con la misma grabación",
  "Record your own thoughts after the tour, not other people. Up to 2 minutes.": "Grabe sus propias impresiones después de la visita, no a otras personas. Hasta 2 minutos.",
  "Groq, an AI service, turns it into text. iToured doesn't keep the recording.": "Groq, un servicio de IA, la convierte en texto. iToured no guarda la grabación.",
  "Tip: tap the microphone on your keyboard to talk instead of typing.": "Consejo: toque el micrófono de su teclado para hablar en vez de escribir.",
  "Signed in. Tap the button to record.": "Ya entró. Toque el botón para grabar.",
  "Sign in to use voice notes. Your notes stay open behind this window.": "Entre para usar notas de voz. Sus notas siguen abiertas detrás de esta ventana.",
  "No microphone found. Please type your note.": "No se encontró un micrófono. Escriba su nota.",
  "The microphone is blocked. Allow it for itoured.com in your browser's settings, or type your note.": "El micrófono está bloqueado. Permítalo para itoured.com en la configuración de su navegador, o escriba su nota.",
  "This browser can't record. Please type your note.": "Este navegador no puede grabar. Escriba su nota.",
  "That was too short. Tap, talk, then tap Stop.": "Fue muy corto. Toque, hable y luego toque Detener.",
  "Added. Check the words and fix anything that's wrong.": "Agregado. Revise el texto y corrija lo que esté mal.",
  "Voice note added to My tours": "Nota de voz agregada a Mis visitas",
  "Your voice note wasn't added. Open the home's notes to try again.": "Su nota de voz no se agregó. Abra las notas de la casa para reintentar.",
  "No connection. Your recording is still here: try again when you're back online.": "Sin conexión. Su grabación sigue aquí: reintente cuando vuelva la conexión.",
  "Couldn't turn that into text. Please try again.": "No se pudo convertir en texto. Inténtelo de nuevo.",
  "We didn't hear any words. Hold the phone closer and try again.": "No se oyeron palabras. Acerque el teléfono e inténtelo de nuevo.",
  "That recording is too long. Keep it under 2 minutes.": "La grabación es muy larga. No pase de 2 minutos.",
  "That's all the voice notes for today. You can still type.": "Llegó al límite de notas de voz por hoy. Aún puede escribir.",
  "Voice notes are busy today. You can still type.": "Las notas de voz están ocupadas hoy. Aún puede escribir.",
  "This browser's recording can't be read. Please type your note.": "No se puede leer la grabación de este navegador. Escriba su nota.",
  "Voice notes are off right now. You can type your note, or use the microphone on your keyboard.": "Las notas de voz no están disponibles ahora. Escriba su nota o use el micrófono de su teclado.",
  "The recording was empty. Please try again.": "La grabación estaba vacía. Inténtelo de nuevo.",
  "Help the next buyer?": "¿Ayudar al próximo comprador?",
  "Tick what you want to share. You'll check it and certify your tour before anything is posted. The rest stays private.": "Marque lo que quiera compartir. Lo revisará y certificará su visita antes de publicar nada. El resto queda privado.",
  "Continue to the review": "Seguir a la reseña",
  "Not now": "Ahora no",
  "Not for sale on iToured now": "Ahora no está en venta en iToured",
  "Passed because:": "Descartada por:",
  "Edit notes": "Editar notas",
  "Add notes": "Agregar notas",
  "You reviewed this home": "Ya reseñó esta casa",
  "Compare": "Comparar",
  "kept on your account": "guardadas en su cuenta",
  "kept in this browser": "guardadas en este navegador",
  "Private notes on the homes you tour, side by side.": "Notas privadas de las casas que visita, lado a lado.",
  "Add a home you toured": "Agregue una casa que visitó",
  "Type its address": "Escriba su dirección",
  "Add": "Agregar",
  "Toured any of your saved homes?": "¿Visitó alguna de sus casas guardadas?",
  "Keep your notes.": "Conserve sus notas.",
  "They live only in this browser until you sign in.": "Solo están en este navegador hasta que entre.",
  "Notes on your account? Sign in to see them here.": "¿Tiene notas en su cuenta? Entre para verlas aquí.",
  "All": "Todas",
  "Show": "Mostrar",
  "Remember every home you tour": "Recuerde cada casa que visita",
  "After a tour, open the home and tap “Toured it? Add private notes”. Say or type what you noticed, then compare your favorites.": "Después de una visita, abra la casa y toque «¿La visitó? Agregue notas privadas». Diga o escriba lo que notó y compare sus favoritas.",
  "Pick one more home to compare": "Elija otra casa para comparar",
  "Type the street address, for example 123 Main St, Boca Raton.": "Escriba la dirección, por ejemplo 123 Main St, Boca Raton.",
  "Compare your tours": "Compare sus visitas",
  "Decision": "Decisión",
  "Est. monthly cost": "Costo mensual est.",
  "Beds": "Hab.",
  "Baths": "Baños",
  "Living area": "Área habitable",
  "Listing": "Anuncio",
  "Monthly cost is an estimate: mortgage, taxes, insurance and any HOA fee given. Listing facts come from the listing; check them before you decide.": "El costo mensual es un estimado: hipoteca, impuestos, seguro y la cuota de HOA si se indica. Los datos vienen del anuncio; verifíquelos antes de decidir.",
  "Check the address, then tap Write a review.": "Revise la dirección y toque Escribir una reseña.",
  "Couldn't open My tours. Check your connection and try again.": "No se pudo abrir Mis visitas. Revise su conexión e inténtelo de nuevo.",
  "Toured it? Add private notes": "¿La visitó? Agregue notas privadas",
  "See all my tours": "Ver todas mis visitas",
  "Request a tour and a licensed local agent will reach out, usually within the hour. After you tour, come back to keep your notes or write a tour review.": "Solicite una visita y un agente local con licencia se comunicará con usted, normalmente en menos de una hora. Después de la visita, vuelva para guardar sus notas o escribir una reseña.",
  "Your review wasn't posted.": "Tu reseña no se publicó.", "Something went wrong on our side when you reviewed this home:": "Algo falló de nuestro lado cuando reseñaste esta casa:",
  "Check it and post": "Revisarla y publicar", "Delete it": "Borrarla", "A review that wasn't posted": "Una reseña que no se publicó",
  "Delete this review? It was never posted.": "¿Borrar esta reseña? Nunca se publicó.",
  "One moment…": "Un momento…", "Sign-in isn't working right now. Please try again in a minute.": "Ahora no se puede entrar. Inténtalo de nuevo en un minuto.",
  "Signed out on this page, but we couldn't reach the server to finish. Keep the page open until you're back online.": "Cerraste sesión en esta página, pero no pudimos avisar al servidor. Deja la página abierta hasta que vuelva la conexión.",
  "This isn't the home your notes are about, so they weren't filled in.": "Esta no es la casa de tus notas, así que no se copiaron.",
  "You're no longer signed in, so this wasn't posted. Post it again to sign in.": "Ya no tienes la sesión abierta, así que no se publicó. Vuelve a publicarla para entrar.",
  "This wasn't posted: we couldn't reach the server. What you wrote is still here. Please try again in a minute.": "No se publicó: no pudimos conectar con el servidor. Lo que escribiste sigue aquí. Inténtalo de nuevo en un minuto.",
  "Tour reviews aren't loading right now. Trying again…": "Las reseñas no cargan en este momento. Intentándolo de nuevo…",
  "Only you can see this: reviews are turned off for this home at the seller's request.": "Solo tú puedes ver esto: el vendedor pidió desactivar las reseñas de esta casa.",
  "Remove this home and its notes from My tours?": "¿Quitar esta casa y sus notas de Mis visitas?",
  // Header, navigation, footer
  "Buy": "Comprar", "Saved homes": "Guardadas", "My tour reviews": "Mis reseñas", "Look up a home": "Buscar una casa",
  "About": "Acerca de", "Search": "Buscar", "Saved": "Guardadas", "My reviews": "Mis reseñas", "Look up": "Buscar casa",
  "Sign in": "Entrar", "Sign out": "Cerrar sesión", "Signed out": "Sesión cerrada", "Account menu": "Menú de la cuenta",
  "About iToured": "Acerca de iToured", "How it works": "Cómo funciona", "FAQ": "Preguntas frecuentes",
  "Homes by city:": "Casas por ciudad:", "Homes by city": "Casas por ciudad", "All cities": "Todas las ciudades", "Cities": "Ciudades",
  "Get the app": "Obtener la app", "I already have it": "Ya la tengo", "Got it. We won't show this again.": "Entendido. No volveremos a mostrar esto.", "Add iToured to your Home Screen: tap the Share button in the address bar, then “Add to Home Screen”.": "Agregue iToured a su pantalla de inicio: toque el botón Compartir en la barra de direcciones y luego “Agregar a inicio”.",
  "Add iToured to your Home Screen: tap the Share button, then “Add to Home Screen”.": "Agregue iToured a su pantalla de inicio: toque el botón Compartir y luego “Agregar a inicio”.",
  "Add iToured to your home screen: tap the menu (☰), then “Add page to” → “Home screen”.": "Agregue iToured a su pantalla de inicio: toque el menú (☰) y luego “Añadir página a” → “Pantalla de inicio”.",
  "Add iToured to your home screen: open the browser menu (⋮), then “Install app” or “Add to Home screen”.": "Agregue iToured a su pantalla de inicio: abra el menú del navegador (⋮) y luego “Instalar app” o “Agregar a la pantalla principal”.",
  "To add iToured to your Home Screen, open itoured.com in Safari (tap ⋯ or the share button, then “Open in Safari”).": "Para agregar iToured a su pantalla de inicio, abra itoured.com en Safari (toque ⋯ o el botón Compartir y luego “Abrir en Safari”).",
  "To add iToured to your home screen, open itoured.com in Chrome (tap ⋮, then “Open in browser”).": "Para agregar iToured a su pantalla de inicio, abra itoured.com en Chrome (toque ⋮ y luego “Abrir en el navegador”).",
  "Get the iToured app: faster, full screen, one tap from your home screen.": "Obtenga la app de iToured: más rápida, a pantalla completa y a un toque desde su pantalla de inicio.", "📲 Get the iToured app": "📲 Obtener la app de iToured", "Install": "Instalar", "Dismiss": "Cerrar",
  "Contact": "Contacto", "Privacy Policy": "Política de privacidad", "Terms of Service": "Términos del servicio",
  "Privacy policy": "Política de privacidad", "Terms of service": "Términos del servicio", "Privacy": "Privacidad", "Terms": "Términos",
  "Primary": "Principal", "iToured home": "Inicio de iToured", "About the agent and brokerage": "Acerca del agente y la correduría",
  "You're already using the iToured app.": "Ya está usando la app de iToured.",

  // Search bar and filters
  "Search and filters": "Búsqueda y filtros", "City, ZIP or “3 beds, no HOA”": "Ciudad, código postal o “3 habitaciones, sin HOA”",
  "Search by place, or describe what you want, for example 3 beds, no HOA, pool under 500k": "Busque por lugar o describa lo que quiere, por ejemplo: 3 habitaciones, sin HOA, piscina, menos de 500k",
  "For sale": "En venta", "Active": "Activo",
  "Pending": "Pendiente", "Under contract": "Bajo contrato", "County": "Condado", "Price": "Precio", "Price range": "Rango de precio",
  "Beds & baths": "Habitaciones y baños", "Bedrooms and bathrooms": "Habitaciones y baños", "Bedrooms": "Habitaciones", "Bathrooms": "Baños",
  "Home type": "Tipo de vivienda", "Seller signals": "Señales del vendedor",
  "Price cut from original list price": "Rebaja desde el precio original",
  "Priced below area": "Precio bajo para la zona",
  "price per sq ft 10%+ under the median for its ZIP and home type": "precio por pie² 10 % o más por debajo de la mediana de su código postal y tipo de vivienda",
  "Motivated seller wording": "Lenguaje de vendedor motivado",
  "\"motivated\", \"bring all offers\", \"priced to sell\", \"as is\", \"estate sale\"…": "\"motivated\", \"bring all offers\", \"priced to sell\", \"as is\", \"estate sale\"… (en el anuncio en inglés)",
  "Hide likely overpriced": "Ocultar las probablemente sobrevaloradas",
  "20%+ above the area, 60+ days on market, no price cut": "20 % o más sobre la zona, más de 60 días en el mercado, sin rebaja",
  "Listed within": "Publicadas en los últimos", "Tip: sort by": "Consejo: ordene por", "Biggest price cut": "Mayor rebaja",
  "to see the largest drops first.": "para ver primero las bajadas más grandes.",
  "Commute": "Trayecto", "Commute time": "Tiempo de trayecto", "Work, school or any address": "Trabajo, escuela o cualquier dirección",
  "e.g. Brickell City Centre, Miami": "p. ej. Brickell City Centre, Miami", "Within": "A no más de", "By": "En",
  "Car": "Auto", "Bike": "Bicicleta", "Walking": "A pie", "Show homes": "Ver casas", "Clear": "Borrar", "Recent searches": "Búsquedas recientes",
  "Saved searches": "Búsquedas guardadas", "Show more": "Ver más", "Show less": "Ver menos", "Listing brokerage": "Corretaje del listado", "Save search": "Guardar búsqueda", "Search saved": "Búsqueda guardada",
  "Save this search": "Guardar esta búsqueda", "Remove from saved searches": "Quitar de búsquedas guardadas",
  "Search saved. Tap the search box to see it.": "Búsqueda guardada. Toque el buscador para verla.",
  "Removed from saved searches": "Quitada de búsquedas guardadas",
  "Typical travel times without traffic; rush hour can take much longer. Routing by OpenRouteService.": "Tiempos típicos sin tráfico; en hora pico puede tardar mucho más. Rutas de OpenRouteService.",
  "Filters": "Filtros", "Has tour reviews": "Con reseñas de visitas", "Only show homes with tour reviews": "Mostrar solo casas con reseñas de visitas",
  "Reset": "Restablecer", "Reset all": "Restablecer todo", "See homes": "Ver casas", "No homes match": "Ninguna casa coincide", "Close filters": "Cerrar filtros",
  "Search as I move the map": "Buscar al mover el mapa", "✕ Close group": "✕ Cerrar grupo", "Close this card": "Cerrar esta tarjeta", "Homes in this group": "Casas de este grupo", "Map": "Mapa", "List": "Lista", "Return to full list": "Ver toda la lista", "Show all homes again": "Ver todas las casas otra vez", "Results": "Resultados", "Map": "Mapa",
  "No min": "Sin mínimo", "No max": "Sin máximo", "Any": "Cualquiera",
  "Monthly payment": "Pago mensual", "Down": "Inicial", "Rate": "Tasa",
  "30-yr loan · includes est. taxes, insurance & HOA": "Préstamo a 30 años · incluye impuestos, seguro y HOA estimados",
  "Home size (sq ft)": "Tamaño de la casa (pies²)", "Lot size": "Tamaño del terreno", "Home age (year built)": "Antigüedad (año de construcción)",
  "Max HOA fee / month": "Cuota máxima de HOA al mes", "Days on market": "Días en el mercado", "Stories": "Pisos", "Garage spaces": "Espacios de garaje", "Unit floor": "Piso de la unidad", "Unit": "Unidad", "Floor": "Piso", "Ground floor": "Planta baja", "No units above": "Sin unidades arriba",
  "Corner / end unit": "Unidad de esquina / extremo", "Corner unit": "Unidad de esquina",
  "New (24h)": "Nuevo (24h)", "7 days": "7 días", "14 days": "14 días", "30 days": "30 días",
  "Single story": "Una planta", "Multi-story": "Varias plantas",
  "Type square feet or acres, like 5,000 or 10 acres": "Escriba pies cuadrados o acres, por ejemplo 5,000 o 10 acres",
  "Enter a lot size like 5,000 (square feet) or 0.5 (acres)": "Escriba un tamaño de lote como 5,000 (pies cuadrados) o 0.5 (acres)",
  "Minimum lot size": "Tamaño mínimo del lote", "Maximum lot size": "Tamaño máximo del lote",
  "Last sold": "Última venta", "Sold in": "Vendida en", "Not sold in": "No vendida en", "From year": "Desde el año", "To year": "Hasta el año",
  "Last sold from year": "Última venta desde el año", "Last sold to year": "Última venta hasta el año",
  "last sold date (sale dates are still being gathered)": "fecha de la última venta (todavía se están reuniendo las fechas de venta)",
  "Checking sale records…": "Revisando registros de ventas…",
  "Lowest price per sq ft first": "Menor precio por pie² primero", "Biggest lot first": "Terreno más grande primero", "Best tour reviews first": "Mejores reseñas de visitas primero", "Most tour reviews first": "Más reseñas de visitas primero", "Sale dates are still being gathered.": "Todavía se están reuniendo las fechas de venta.",
  "The home's last recorded sale, from county property appraiser records (Broward and Palm Beach; Miami-Dade 2025–2026 only). Homes with no sale date on file are left out of \"Sold in\" and kept with \"Not sold in\".":
    "La última venta registrada de la casa, según los registros del tasador de propiedades del condado (Broward y Palm Beach; Miami-Dade solo 2025–2026). Las casas sin fecha de venta registrada no aparecen con \"Vendida en\" y se mantienen con \"No vendida en\".",
  "Condos: from the unit floor and building stories in the listing. Townhouses and villas count as no units above (one-story ones as ground floor too). Floor range is for condos. Agents type these in: confirm before you make an offer.":
    "Condominios: según el piso de la unidad y los pisos del edificio que indica el anuncio. Los townhouses y villas cuentan como sin unidades arriba (los de un piso, también como planta baja). El rango de pisos es solo para condominios. Los agentes escriben estos datos: confírmelos antes de hacer una oferta.",  "Minimum photos": "Mínimo de fotos",
  "Why review a home you toured: 30 seconds.": "Por qué reseñar una vivienda que visitó (video en inglés, 30 segundos).",
  "Visitor": "Visitante", "Scout": "Explorador", "Contributor": "Colaborador", "Top Reviewer": "Reseñador destacado",
  "1 published tour review": "1 reseña de visita publicada", "5 published tour reviews": "5 reseñas de visitas publicadas",
  "15 published tour reviews and 25 Helpful votes": "15 reseñas de visitas publicadas y 25 votos de Útil",
  "First review": "Primera reseña", "Condo pro": "Experto en condominios", "ZIP expert": "Experto del código postal",
  "Most helpful": "Muy útil", "Review in Spanish": "Reseña en español", "🥇 First review": "🥇 Primera reseña",
  "Write the first review of a home (counts after 3 days)": "Escriba la primera reseña de una vivienda (cuenta después de 3 días)",
  "Review 5 condos": "Reseñe 5 condominios", "Review 5 homes in one ZIP code": "Reseñe 5 viviendas en un mismo código postal",
  "Get 10 Helpful votes": "Reciba 10 votos de Útil", "Write a review in Spanish": "Escriba una reseña en español",
  "Earned": "Obtenida", "Badges": "Insignias", "points": "puntos", "Helpful votes": "votos de Útil", "Helpful vote": "voto de Útil",
  "published reviews": "reseñas publicadas", "published review": "reseña publicada",
  "Your reviewer level": "Su nivel de reseñador", "Progress to the next level": "Avance al siguiente nivel",
  "How points and levels work": "Cómo funcionan los puntos y los niveles",
  "The first review of this home on iToured": "La primera reseña de esta vivienda en iToured",
  "You've reached the top level.": "Llegó al nivel más alto.",
  "Up to 3 reviews a day count toward points and levels. Points never depend on your star rating or whether your review is positive or negative.": "Hasta 3 reseñas al día cuentan para los puntos y los niveles. Los puntos nunca dependen de sus estrellas ni de si su reseña es positiva o negativa.",
  "Points have no cash value and can't be exchanged for anything.": "Los puntos no tienen valor en efectivo y no se pueden canjear por nada.",
  "Levels next to names (Scout, Contributor, Top Reviewer) count published reviews and Helpful votes, never star ratings.": "Los niveles junto a los nombres (Explorador, Colaborador, Reseñador destacado) cuentan reseñas publicadas y votos de Útil, nunca las estrellas.",
  "Only you see your points. Other buyers see your level next to your name.": "Solo usted ve sus puntos. Los demás compradores ven su nivel junto a su nombre.",
  "You saved this home. Did you tour it? Share what the listing doesn't tell you.": "Guardó esta vivienda. ¿La visitó? Cuente lo que el anuncio no dice.",
  "Check these reviewers": "Revise estos reseñadores",
  "These accounts posted 3 or more reviews within 24 hours. That can be a real house hunter on a busy weekend, or someone posting reviews of homes they didn't tour.": "Estas cuentas publicaron 3 o más reseñas en 24 horas. Puede ser alguien que buscó casa todo un fin de semana, o alguien que reseña viviendas que no visitó.",
  "Listing type": "Tipo de anuncio", "Open house this week": "Casa abierta esta semana", "Price reduced": "Precio rebajado",
  "New construction": "Construcción nueva", "Foreclosures": "Ejecuciones hipotecarias", "3D / virtual tour": "Recorrido 3D / virtual",
  "Hide 55+ communities": "Ocultar comunidades 55+", "Features": "Características", "Pool": "Piscina", "Waterfront": "Frente al agua",
  "Ocean access": "Acceso al océano", "Boat dock": "Muelle para bote", "Impact windows": "Ventanas de impacto", "Golf": "Golf",
  "CBS": "CBS (bloque de concreto)", "STR allowed": "Alquiler a corto plazo permitido", "Gated": "Con acceso controlado", "View": "Vista",
  "Fireplace": "Chimenea", "Solar panels": "Paneles solares", "EV charging": "Carga para autos eléctricos", "Tour reviews": "Reseñas de visitas",
  "Minimum tour rating": "Calificación mínima", "3+ stars": "3+ estrellas", "4+ stars": "4+ estrellas", "4.5+ stars": "4.5+ estrellas",
  "Keywords": "Palabras clave", "e.g. new roof, \"hurricane shutters\", seawall": "p. ej. new roof, \"hurricane shutters\", seawall (en inglés)",
  "Ocean access, oceanfront, Intracoastal or no fixed bridges": "Acceso al océano, frente al mar, Intracostero o sin puentes fijos",
  "Concrete block / concrete construction": "Construcción de bloque de concreto", "Short-term rentals allowed": "Se permite alquiler a corto plazo",
  "From the listing's power-production details or description": "Según los datos de energía o la descripción del anuncio",
  "From the listing's parking/electric details or description": "Según los datos de estacionamiento/electricidad o la descripción del anuncio",
  "Close": "Cerrar", "Filter": "Filtrar",

  // Results list
  "South Florida homes for sale": "Casas en venta en el sur de la Florida", "Sort": "Ordenar", "Recommended": "Recomendadas",
  "Newest listings": "Más recientes", "Biggest price cut (%)": "Mayor rebaja (%)", "Price (low to high)": "Precio (de menor a mayor)",
  "Price (high to low)": "Precio (de mayor a menor)", "Price per sq ft": "Precio por pie²", "Largest home": "Casa más grande",
  "Largest lot": "Terreno más grande", "Top tour rating": "Mejor calificación", "Most tour reviews": "Más reseñas",
  "Remove this filter": "Quitar este filtro", "Remove those filters": "Quitar esos filtros",
  "From the county property appraiser. Recent sales can take a few weeks to appear.": "Del tasador de propiedades del condado. Las ventas recientes pueden tardar unas semanas en aparecer.",
  "Active listings only": "Solo anuncios activos", "Only active listings are shown": "Solo se muestran anuncios activos",
  "No homes match these filters": "Ninguna casa cumple estos filtros", "Try widening the price range or removing a feature.": "Pruebe a ampliar el rango de precio o quitar una característica.",
  "Look up this home": "Consultar esta casa",
  "No home for sale at this address": "No hay una casa en venta en esta dirección", "It may be sold or off the market. Check the spelling, or search the street name only.": "Puede que se haya vendido o ya no esté en venta. Revise cómo lo escribió o busque solo el nombre de la calle.",
  "Clear all filters": "Borrar todos los filtros", "No tour reviews yet": "Aún no hay reseñas de visitas", "See what listing photos don't show.": "Vea lo que las fotos del anuncio no muestran.", "Buyers who toured a home review it here.": "Aquí los compradores que visitaron una casa la reseñan.",
  "No reviewed homes match these filters": "Ninguna casa con reseñas cumple estos filtros", "Show all homes": "Ver todas las casas",
  "iToured is new, so no home for sale has a tour review yet. Toured one? Find it and write the first review: it helps the next buyer.": "iToured es nuevo, así que aún ninguna casa en venta tiene una reseña de visita. ¿Visitó una? Búsquela y escriba la primera reseña: ayuda al siguiente comprador.", "bd": "hab", "ba": "baños", "sqft": "pies²", "beds": "hab.", "baths": "baños", "· View all": "· Ver todas", "· Enlarge": "· Ampliar", "bed": "hab.", "bath": "baño",
  "Single Family": "Unifamiliar", "Condo": "Condominio", "Townhouse": "Townhouse", "Multi-Family": "Multifamiliar", "Mobile/Manufactured": "Casa móvil/prefabricada",
  "Land": "Terreno", "Vacant land": "Terreno baldío", "Lot size unclear": "Tamaño del lote no claro",
  "Home reviews from people who walked through": "Reseñas de casas de quienes las recorrieron",
  "iToured is a South Florida home search where the reviews come from buyers who toured the home in person. Listing photos are taken to sell; a tour review tells you what they leave out, like water staining, road noise, deferred maintenance or a floor plan that feels different once you're inside.":
    "iToured es un buscador de casas del sur de la Florida donde las reseñas vienen de compradores que visitaron la casa en persona. Las fotos del anuncio están hechas para vender; una reseña de visita le cuenta lo que no muestran, como manchas de humedad, ruido de la calle, mantenimiento atrasado o una distribución que se siente distinta por dentro.",
  "Search homes for sale across Miami-Dade, Broward and Palm Beach counties, read what touring buyers noticed, and add your own review after a showing or open house. Every reviewer certifies they toured the home and has no connection to the seller.":
    "Busque casas en venta en los condados de Miami-Dade, Broward y Palm Beach, lea lo que notaron otros compradores en sus visitas y agregue su propia reseña después de una visita o casa abierta. Cada persona que escribe una reseña certifica que visitó la casa y que no tiene relación con el vendedor.",
  "Tour reviews are opinions of signed-in users who certify they toured the home; they are not verified by the listing broker or BeachesMLS.":
    "Las reseñas son opiniones de usuarios registrados que certifican haber visitado la casa; no las verifica el corredor del anuncio ni BeachesMLS.",
  "iToured is a home search where buyers who toured a home share what the listing doesn't tell you. Listings are provided by BeachesMLS.":
    "iToured es un buscador de casas donde los compradores que visitaron una casa cuentan lo que el anuncio no dice. Los anuncios los proporciona BeachesMLS.",
  "Sample data (test mode).": "Datos de muestra (modo de prueba).",

  // Listing page
  "Back to search": "Volver a la búsqueda", "← Back to search": "← Volver a la búsqueda", "← Back": "← Volver", "Listing photos": "Fotos del anuncio",
  "About this home": "Acerca de esta casa", "Key facts": "Datos clave", "Property type": "Tipo de propiedad", "Year built": "Año de construcción",
  "Price / sqft": "Precio / pie²", "HOA": "HOA", "Garage": "Garaje", "Days listed": "Días publicada", "Annual taxes (per listing)": "Impuestos anuales (según el anuncio)",
  "Style": "Estilo", "None listed": "No indicado", "Not given in the listing. Ask the listing agent.": "No aparece en el anuncio. Pregunte al agente del anuncio.", "HOA not included: not given in the listing": "HOA no incluida: no aparece en el anuncio", "None": "Ninguno", "Not listed": "No indicado", "Neighborhood": "Vecindario",
  "Construction": "Construcción", "Roof": "Techo", "Foundation": "Cimientos", "Windows": "Ventanas", "Storm protection": "Protección contra tormentas",
  "Want to see it in person?": "¿Quiere verla en persona?",
  "Request a tour": "Solicitar una visita", "Toured it? Write a review": "¿La visitó? Escriba una reseña", "Write a tour review": "Escribir una reseña",
  "Tour it, then come back to review it": "Visítela y luego vuelva para reseñarla",
  "Listing information provided by BeachesMLS through IDX. Listing courtesy of": "Información del anuncio proporcionada por BeachesMLS mediante IDX. Anuncio cortesía de",
  "Listing courtesy of": "Anuncio cortesía de", "Listed by": "Publicado por", "Listing provided by BeachesMLS": "Anuncio proporcionado por BeachesMLS",
  "Calculated by iToured from the listing's prices and other active listings nearby": "Calculado por iToured con los precios del anuncio y otros anuncios activos cercanos",
  "View photos ↗": "Ver fotos ↗", "Satellite": "Satélite", "Street map": "Mapa de calles", "Satellite view of the property": "Vista satelital de la propiedad",
  "Satellite view of the neighborhood": "Vista satelital del vecindario", "Previous": "Anterior", "Next": "Siguiente",

  // Public records, flood, solar, calculator
  "Public records & taxes": "Registros públicos e impuestos", "County property records · not from BeachesMLS": "Registros de propiedad del condado · no provienen de BeachesMLS",
  "Parcel ID": "Número de parcela", "Land use": "Uso del suelo", "Market (just) value": "Valor de mercado (just value)", "Assessed value": "Valor tasado",
  "Taxable value": "Valor imponible", "Land value": "Valor del terreno", "Homestead exemption": "Exención homestead (vivienda principal)",
  "Year built (actual / effective)": "Año de construcción (real / efectivo)", "Living area (county)": "Área habitable (condado)",
  "Owner of record": "Propietario registrado", "Last sale": "Última venta", "Prior sale": "Venta anterior", "Sale history": "Historial de ventas",
  "Current owner's taxes": "Impuestos del dueño actual", "Est. taxes after you buy": "Impuestos estimados después de comprar",
  "Tax bills & payment status ↗": "Facturas de impuestos y estado de pago ↗", "Owner & full property record ↗": "Propietario y registro completo ↗",
  "Search the property appraiser ↗": "Buscar en el tasador de propiedades ↗", "Parcel number copied": "Número de parcela copiado",
  "Parcel number from the MLS listing.": "Número de parcela según el anuncio del MLS.",
  "The state's statewide parcel data doesn't list this unit separately, so its values and tax estimate aren't shown here. The county's own records for this unit:":
    "Los datos estatales de parcelas no listan esta unidad por separado, así que sus valores y el estimado de impuestos no se muestran aquí. Los registros del condado para esta unidad:",
  "County records are slow right now. Still trying…": "Los registros del condado están lentos ahora mismo. Seguimos intentando…",
  "Sending…": "Enviando…", "Loading all homes…": "Cargando todas las casas…", "Loading listings…": "Cargando anuncios…", "Times come from the listing agent. Check before you go.": "Los horarios los da el agente del anuncio. Confirme antes de ir.", "Check with the listing agent": "Consulte con el agente del anuncio", "Listing details are typed in by the listing agent. See something else wrong?": "Los datos del anuncio los escribe el agente del anuncio. ¿Ve algo más que esté mal?", "Not on the map": "No está en el mapa", "Not given": "No indicada",
  "The map location in this listing doesn't match its address, so this home isn't on the map, and its flood zone, schools and nearby places aren't shown.": "La ubicación en el mapa de este anuncio no coincide con su dirección, así que esta casa no aparece en el mapa y no se muestran su zona de inundación, escuelas ni lugares cercanos.",
  "The map location in this listing doesn't match its address, so the map, flood zone, schools and nearby places are left off. Open the address in Google Maps, or ask the listing agent.": "La ubicación en el mapa de este anuncio no coincide con su dirección, así que no se muestran el mapa, la zona de inundación, las escuelas ni los lugares cercanos. Abra la dirección en Google Maps o pregunte al agente del anuncio.",
  "Condos have an association, but this listing doesn't give the HOA fee. The monthly cost estimate leaves it out.": "Los condominios tienen asociación, pero este anuncio no indica la cuota de HOA. El costo mensual estimado no la incluye.",
  "This listing says there's an association but doesn't give the HOA fee. The monthly cost estimate leaves it out.": "Este anuncio dice que hay asociación, pero no indica la cuota de HOA. El costo mensual estimado no la incluye.",
  "The lot size in the listing doesn't fit the price (likely an entry error).": "El tamaño del lote en el anuncio no concuerda con el precio (probablemente un error al ingresarlo).",
  "The listing gives bedrooms but 0 bathrooms.": "El anuncio indica habitaciones pero 0 baños.",
  "Questionable listing data": "Datos dudosos en anuncios", "Report a problem": "Reportar un problema", "Send report": "Enviar reporte", "What kind of problem?": "¿Qué tipo de problema?",
  "Something broken, wrong or confusing on iToured? Tell us and the site owner will look into it.": "¿Algo no funciona, está mal o confunde en iToured? Cuéntenos y el dueño del sitio lo revisará.",
  "Something isn't working": "Algo no funciona", "Wrong or missing listing information": "Información del anuncio incorrecta o faltante",
  "Map problem": "Problema con el mapa", "Search or filters": "Búsqueda o filtros", "Something else": "Otra cosa", "What happened?": "¿Qué pasó?",
  "For example: the Price filter doesn't change the homes shown": "Por ejemplo: el filtro de Precio no cambia las casas que aparecen",
  "Email (optional, if you'd like a reply)": "Correo electrónico (opcional, si desea respuesta)",
  "We also receive the page you're on, your browser type and screen size. Please don't include other personal details.": "También recibimos la página en la que está, el tipo de navegador y el tamaño de la pantalla. No incluya otros datos personales.",
  "Please describe the problem in a few words.": "Describa el problema en pocas palabras.", "That email address doesn't look right.": "Ese correo electrónico no parece correcto.",
  "Thanks! Your report was sent to the site owner.": "¡Gracias! Su reporte se envió al dueño del sitio.",
  // Listing page: "Your search" highlights
  "Your search": "Su búsqueda", "Highlight": "Resaltar", "Keyword found in": "Palabra clave encontrada en",
  "Keyword found in the listing's other MLS details, not shown on this page.": "Palabra clave encontrada en otros datos del MLS de este anuncio, que no se muestran en esta página.",
  "Subdivision": "Urbanización", "Waterfront features": "Características frente al agua", "Boat & dock features": "Muelle y embarcaciones",
  "Lot features": "Características del lote", "Parking": "Estacionamiento", "Security": "Seguridad",
  // Filters: Must / Optional features
  "Must": "Requerido", "Optional": "Opcional", "Must have or optional": "Requerido u opcional",
  "Optional features this home has": "Características opcionales que tiene esta casa",
  "You've sent several reports today. Please try again tomorrow.": "Ya envió varios reportes hoy. Intente de nuevo mañana.",
  "Your report couldn't be sent. Please try again in a minute.": "No se pudo enviar su reporte. Intente de nuevo en un minuto.",
  "See something wrong on this page?": "¿Ve algo incorrecto en esta página?",
  "Short sales": "Ventas cortas (short sale)", "Type of sale": "Tipo de venta", "Foreclosures / bank owned": "Ejecuciones hipotecarias / del banco",
  "Auctions only": "Solo subastas", "Hide auctions": "Ocultar subastas", "Auctions": "Subastas", "No auctions": "Sin subastas", "Foreclosure": "Ejecución hipotecaria", "55+ communities only": "Solo comunidades 55+", "Not in a FEMA flood zone": "Fuera de zona de inundación de FEMA",
  "From FEMA’s flood maps at the home’s map location (zone X, outside the special flood hazard areas). Miami-Dade, Broward and Palm Beach only.":
    "Según los mapas de inundación de FEMA en la ubicación de la casa (zona X, fuera de las zonas especiales de riesgo de inundación). Solo Miami-Dade, Broward y Palm Beach.",
  "Pets and rentals": "Mascotas y alquileres", "Pets allowed": "Se aceptan mascotas", "Rentals allowed": "Se permite alquilar",
  "From the listing description. The association’s rules decide: ask for them before you make an offer.": "Según la descripción del anuncio. Las reglas de la asociación son las que cuentan: pídalas antes de hacer una oferta.",
  "No pool": "Sin piscina", "Ocean": "Océano", "Water": "Agua", "Golf course": "Campo de golf", "City / skyline": "Ciudad / horizonte",
  "Short sale": "Venta corta (short sale)", "55+ communities": "Comunidades 55+", "Description: pets allowed": "Descripción: se aceptan mascotas",
  "Description: rentals allowed": "Descripción: se permite alquilar", "Ocean view": "Vista al océano", "Water view": "Vista al agua",
  "Golf course view": "Vista al campo de golf", "City / skyline view": "Vista a la ciudad", "Pets allowed (description)": "Se aceptan mascotas (descripción)",
  "Rentals allowed (description)": "Se permite alquilar (descripción)", "Cheapest first. Tap one to see it.": "Primero las más baratas. Toque una para verla.", "The MLS gives these homes one map point, often one point for a whole complex. Each shows its own address.": "El MLS ubica estas casas en un mismo punto del mapa, a menudo un solo punto para todo un complejo. Cada una muestra su propia dirección.", "Financing": "Financiamiento", "Assumable loan": "Préstamo asumible",
  "Description: assumable loan": "Descripción: préstamo asumible", "Assumable loan (description)": "Préstamo asumible (descripción)",
  "The description says the seller’s mortgage can be taken over, often at a lower rate. The lender must approve the buyer: confirm the rate and terms with the listing agent.":
    "La descripción dice que la hipoteca del vendedor se puede asumir, a menudo a una tasa más baja. El prestamista debe aprobar al comprador: confirme la tasa y las condiciones con el agente del vendedor.", "Checking flood zones…": "Revisando zonas de inundación…", "Checking descriptions…": "Revisando descripciones…",
  "Flood zone (FEMA map)": "Zona de inundación (mapa de FEMA)", "No FEMA zone mapped here": "FEMA no tiene zona marcada aquí",
  "Edit": "Editar", "Edit your review": "Editar su reseña", "Save changes": "Guardar cambios", "Review updated": "Reseña actualizada",
  "Copy address": "Copiar dirección", "Open in Google Maps ↗": "Abrir en Google Maps ↗",
  "Show fewer": "Mostrar menos",
  "View on map": "Ver en el mapa", "View on iToured map": "Ver en el mapa de iToured", "Not in your current search filters": "No está en sus filtros de búsqueda actuales",
  "Parks and traffic": "Parques y tráfico", "Parks & traffic": "Parques y tráfico", "Near a park": "Cerca de un parque",
  "Away from busy roads": "Lejos de vías con mucho tráfico",
  "no road with 10,000+ cars a day within about 500 ft": "ninguna vía con 10,000+ autos al día a menos de unos 500 pies",
  "Straight-line distance from the home's map location. Parks from": "Distancia en línea recta desde la ubicación de la casa en el mapa. Parques de",
  "; traffic from Florida DOT counts (state-counted roads only). Miami-Dade, Broward and Palm Beach only.": "; tráfico según los conteos del Departamento de Transporte de Florida (solo vías que el estado cuenta). Solo Miami-Dade, Broward y Palm Beach.",
  "Nearest park": "Parque más cercano", "None within 2 miles": "Ninguno a menos de 2 millas", "None within 1 km (0.6 mi)": "Ninguna a menos de 1 km (0.6 mi)",
  "· the home's map location is inside the park": "· la ubicación de la casa en el mapa está dentro del parque",
  "Straight-line distance from the home's map location, not walking distance. Parks:": "Distancia en línea recta desde la ubicación de la casa en el mapa, no distancia a pie. Parques:",
  ". Traffic: Florida DOT annual average daily traffic counts, which cover state-counted roads only. Not from BeachesMLS.": ". Tráfico: conteos de tráfico diario promedio anual del Departamento de Transporte de Florida, que solo cubren las vías que cuenta el estado. No es información de BeachesMLS.",
  "Checking parks and roads…": "Revisando parques y vías…",
  "Cash needed to buy (est.)": "Efectivo necesario para comprar (est.)", "Closing costs (2%–5%)": "Gastos de cierre (2 %–5 %)",
  "Total at closing": "Total al cierre", "Source:": "Fuente:",
  "Closing costs usually run 2% to 5% of the price; your lender's Loan Estimate has the real figure. The deposit you pay when the contract is signed counts toward this total, not on top of it.": "Los gastos de cierre suelen ser del 2 % al 5 % del precio; la estimación de préstamo (Loan Estimate) de su prestamista tiene la cifra real. El depósito que paga al firmar el contrato cuenta dentro de este total, no se suma.",
  "You'll sign in with Google when you post. Only your first name and last initial are shown.": "Iniciará sesión con Google al publicar. Solo se muestran su nombre y la inicial de su apellido.",
  "Condition & upkeep": "Estado y mantenimiento", "Matches the listing": "Coincide con el anuncio", "Layout & natural light": "Distribución y luz natural", "Street & neighborhood": "Calle y vecindario", "Quietness": "Tranquilidad", "Overall": "General",
  "Write it first; what you type stays here while you sign in. Reviews show only your first name and last initial; your email is never shown.": "Escríbala primero; lo que escriba se queda aquí mientras inicia sesión. Las reseñas muestran solo su nombre y la inicial de su apellido; su correo nunca se muestra.",
  "Sign in and post": "Iniciar sesión y publicar",
  "Sign in to post your review. It stays open behind this window, so nothing you typed is lost.": "Inicie sesión para publicar su reseña. Sigue abierta detrás de esta ventana, así que no se pierde nada de lo que escribió.",
  "You've already reviewed this home. Edit that review from My reviews.": "Ya reseñó esta casa. Edite esa reseña desde Mis reseñas.",
  "Recently reviewed homes": "Casas reseñadas recientemente", "Previous photo": "Foto anterior", "Next photo": "Foto siguiente",
  "Saved to your homes": "Guardada en sus casas", "Removed from saved homes": "Quitada de sus casas guardadas",
  "Saved. Sign in to keep it on every device.": "Guardada. Inicie sesión para tenerla en todos sus dispositivos.",
  "Keep these homes.": "Conserve estas casas.",
  "Saves live only in this browser until you sign in. Sign in to keep them and see them on your other devices.": "Lo guardado queda solo en este navegador hasta que inicie sesión. Inicie sesión para conservarlo y verlo en sus otros dispositivos.",
  "Saved homes on your account? Sign in to see them here.": "¿Tiene casas guardadas en su cuenta? Inicie sesión para verlas aquí.",
  "Saved homes and searches on your account? Sign in to see them here.": "¿Tiene casas y búsquedas guardadas en su cuenta? Inicie sesión para verlas aquí.",
  "Share": "Compartir", "Share iToured": "Compartir iToured", "Share this search": "Compartir esta búsqueda", "Copy link": "Copiar enlace",
  "Text message": "Mensaje de texto", "WhatsApp": "WhatsApp",
  "Schools": "Escuelas", "Zoned for": "Zona escolar", "Any schools": "Cualquier escuela", "A-rated": "Calificación A", "A- or B-rated": "Calificación A o B",
  "Level": "Nivel", "Elementary": "Primaria", "Middle": "Intermedia", "High": "Escuela superior", "All three": "Las tres",
  "Elementary school": "Escuela primaria", "Middle school": "Escuela intermedia", "High school": "Escuela superior (high school)", "· not graded": "· sin calificación",
  "Public schools the home’s map location is zoned for, from the school districts’ attendance zones, with the latest Florida Department of Education grades, which change each year. Miami-Dade, Broward and Palm Beach only: homes in other counties aren’t shown with this filter. Zones can change: confirm with the school district.":
    "Escuelas públicas asignadas a la ubicación de la casa en el mapa, según las zonas de asistencia de los distritos escolares, con las calificaciones más recientes del Departamento de Educación de Florida, que cambian cada año. Solo Miami-Dade, Broward y Palm Beach: las casas de otros condados no aparecen con este filtro. Las zonas pueden cambiar: confírmelo con el distrito escolar.",
  "Florida school grades ↗": "Calificaciones escolares de Florida ↗", "Checking school zones…": "Revisando zonas escolares…",
  "Flood & elevation": "Inundación y elevación", "Ground elevation": "Elevación del terreno", "Flood zone (from the listing)": "Zona de inundación (según el anuncio)",
  "Not stated in the listing": "No indicada en el anuncio", "Not available": "No disponible", "Loading…": "Cargando…",
  "Elevation is the ground at the home's map location (NAVD88), not the floor height. Flood insurance depends on the FEMA flood zone and the home's elevation certificate, so ask the seller for the certificate.":
    "La elevación es la del terreno en la ubicación de la casa en el mapa (NAVD88), no la altura del piso. El seguro contra inundaciones depende de la zona de inundación de FEMA y del certificado de elevación de la casa, así que pida el certificado al vendedor.",
  "FEMA flood map for this address ↗": "Mapa de inundación de FEMA para esta dirección ↗", "Flood zone": "Zona de inundación", "Flood insurance": "Seguro contra inundaciones",
  "Solar potential": "Potencial solar", "Sunshine on the roof": "Sol sobre el techo", "Room for": "Espacio para", "A typical system here": "Un sistema típico aquí",
  "Monthly cost estimate": "Costo mensual estimado", "Down payment (%)": "Pago inicial (%)", "Interest rate (%)": "Tasa de interés (%)", "Loan term (yrs)": "Plazo del préstamo (años)",
  "Principal & interest": "Capital e intereses", "Property tax": "Impuesto a la propiedad", "Home insurance": "Seguro de la vivienda",
  "Lot rent": "Renta del lote", "Lot rent not included: the description mentions it but not the amount": "Renta del lote no incluida: la descripción la menciona pero no da el monto",
  "Lot rent from the listing description": "Renta del lote según la descripción del anuncio",
  "Fee in the description": "Cuota en la descripción", "Fee mentioned, amount not given": "Cuota mencionada, sin monto",
  "Auction": "Subasta", "Auction.": "Subasta.", "Sold at auction: the price may be an opening bid": "Se vende en subasta: el precio puede ser la oferta inicial",
  "The description gives this price as the suggested opening bid. The sale price is set by bidding.": "La descripción indica este precio como la oferta inicial sugerida. El precio de venta lo fijan las ofertas.",
  "The sale price is set by bidding, so it may end up above this price.": "El precio de venta lo fijan las ofertas, así que puede terminar por encima de este precio.",
  "Unit floor above the building's stories": "Piso de la unidad por encima de los pisos del edificio",
  "Single family, but the description says condo": "Unifamiliar, pero la descripción dice condominio", "Auction date has passed": "La fecha de la subasta ya pasó",
  "The MLS lists this as a single-family home, but its description calls it a condo. It may show up in the wrong home type search.":
    "El MLS la registra como casa unifamiliar, pero su descripción la llama condominio. Puede aparecer en la búsqueda de otro tipo de vivienda.",

  // Reviews
  "No reviews yet": "Aún no hay reseñas", "No tour reviews yet.": "Aún no hay reseñas de visitas.",
  "No reviews yet. Reviews can only be written by signed-in users who certify they toured the home in person.":
    "Aún no hay reseñas. Solo pueden escribirlas usuarios registrados que certifiquen haber visitado la casa en persona.",
  "Tour reviews are opinions of iToured users, not information from BeachesMLS or the listing broker.":
    "Las reseñas de visitas son opiniones de usuarios de iToured, no información de BeachesMLS ni del corredor del anuncio.",
  "Review your tour": "Reseñe su visita", "Date you toured": "Fecha de la visita", "How did you tour it? *": "¿Cómo la visitó? *", "Date you toured *": "Fecha de la visita *", "Overall *": "General *",
  "Private showing": "Visita privada", "Builder tour": "Visita de constructor", "Compared with the photos": "Comparada con las fotos", "Better": "Mejor", "About the same": "Más o menos igual", "Worse": "Peor",
  "Worth touring?": "¿Vale la pena visitarla?", "Worth touring": "Vale la pena visitarla", "Maybe": "Tal vez", "What stood out?": "¿Qué le llamó la atención?",
  "Great natural light": "Mucha luz natural", "Bigger than expected": "Más grande de lo esperado", "Good layout": "Buena distribución", "Well kept": "Bien cuidada", "Quiet street": "Calle tranquila", "Great view": "Muy buena vista", "Good storage": "Buen espacio para guardar",
  "Dark inside": "Oscura por dentro", "Smaller than expected": "Más pequeña de lo esperado", "Awkward layout": "Distribución incómoda", "Needs repairs": "Necesita reparaciones", "Road noise": "Ruido de tráfico", "Strong odors": "Olores fuertes", "Signs of water damage": "Señales de daños por agua",
  "One thing the next buyer should know *": "Algo que el próximo comprador debería saber *", "Add more detail": "Agregar más detalles", "Toured this home?": "¿Visitó esta casa?",
  "Write one line the next buyer should know (at least 10 characters).": "Escriba una línea que el próximo comprador debería saber (al menos 10 caracteres).",
  "Looks wrong. Ask the listing agent.": "Parece incorrecta. Pregunte al agente del anuncio.", "HOA not included: the fee in the listing looks wrong": "HOA no incluida: la cuota del anuncio parece incorrecta",
  "e.g. Exactly like the photos, but the street is busy": "p. ej. Igual que en las fotos, pero la calle es transitada",
  "Your tour, in detail": "Su visita, en detalle", "Not sure what to write? Things buyers only learn in person:": "¿No sabe qué escribir? Cosas que solo se descubren en persona:",
  "Visible moisture staining, or signs of previous water damage": "Manchas de humedad visibles o señales de daños por agua",
  "Road noise, or a busier street than you expected": "Ruido de tráfico o una calle más transitada de lo esperado",
  "Poor workmanship or signs of deferred maintenance": "Trabajos mal hechos o señales de mantenimiento atrasado",
  "An awkward floor plan that the photos hide": "Una distribución incómoda que las fotos esconden",
  "Positive surprises, like better natural light or a quieter neighborhood than expected": "Sorpresas positivas, como más luz natural o un vecindario más tranquilo de lo esperado",
  "Describe the home and street, not the people who live nearby.": "Describa la casa y la calle, no a las personas que viven cerca.",
  "What you liked": "Lo que le gustó", "Watch out for": "Tenga en cuenta", "Liked": "Le gustó", "Liked:": "Le gustó:", "Watch out for:": "Tenga en cuenta:",
  "I certify that I personally toured": "Certifico que visité personalmente",
  "in person on the date above, that this review reflects my own experience, and that I am not the owner, listing agent, or affiliated with the seller.":
    "en persona en la fecha indicada, que esta reseña refleja mi propia experiencia y que no soy el propietario, el agente del anuncio ni tengo relación con el vendedor.",
  "Post review": "Publicar reseña", "Report": "Reportar", "Delete": "Eliminar", "Review deleted": "Reseña eliminada",
  "Thanks for the feedback": "Gracias por su opinión", "You already marked this helpful": "Ya marcó esta reseña como útil",
  "You've already reviewed this home.": "Ya reseñó esta casa.", "Earlier tour": "Visita anterior",
  "The reviewer certified they toured this home in person": "La persona certificó que visitó esta casa en persona",
  "This review was written when the home was listed earlier, or from Look up a home. Its condition may have changed since.":
    "Esta reseña se escribió cuando la casa estuvo publicada antes, o desde Buscar una casa. Su estado puede haber cambiado desde entonces.",
  "Only you can see this for now: it will appear after a quick check.": "Por ahora solo usted la ve: aparecerá después de una revisión rápida.",
  "Reviews are turned off for this home at the seller's request.": "Las reseñas están desactivadas para esta casa a pedido del vendedor.",
  "Reviews are turned off for this listing at the seller's request.": "Las reseñas están desactivadas para este anuncio a pedido del vendedor.",
  "Tour reviews nearby": "Reseñas de visitas cercanas",
  "Reviews of other homes within a quarter mile, not this one.": "Reseñas de otras viviendas a menos de un cuarto de milla, no de esta.",
  "Same building": "Mismo edificio",
  "Next door or across the street": "Al lado o enfrente",
  "The seller asked that tour reviews not be shown while this home is for sale.": "El vendedor pidió que las reseñas de visitas no se muestren mientras la vivienda esté a la venta.",
  "Thanks — your review will be published after this home leaves the market. You can see it in My reviews.": "Gracias: su reseña se publicará cuando la vivienda salga del mercado. Puede verla en Mis reseñas.",
  "Toured it? You can still write a review: it will be published after the home leaves the market.": "¿La visitó? Igual puede escribir una reseña: se publicará cuando la vivienda salga del mercado.",
  "Your review will be published after the home leaves the market.": "Su reseña se publicará cuando la vivienda salga del mercado.",
  "You can still write one: it will be published after the home leaves the market.": "Igual puede escribir una: se publicará cuando la vivienda salga del mercado.",
  "Only you can see this for now: the seller asked that reviews not be shown while this home is for sale. It will be published after the home leaves the market.": "Por ahora solo usted la ve: el vendedor pidió que las reseñas no se muestren mientras la vivienda esté a la venta. Se publicará cuando salga del mercado.",
  "Thanks! Your review will be published after this home leaves the market.": "¡Gracias! Su reseña se publicará cuando la vivienda salga del mercado.",
  "The seller asked that reviews not be shown while this home is for sale. Yours will be published after it leaves the market.": "El vendedor pidió que las reseñas no se muestren mientras la vivienda esté a la venta. La suya se publicará cuando salga del mercado.",
  "Report this review": "Reportar esta reseña", "Tell us what's wrong. Reviews with several reports are hidden until we check them.":
    "Cuéntenos qué está mal. Las reseñas con varios reportes se ocultan hasta que las revisemos.",
  "Details (optional)": "Detalles (opcional)", "Send report": "Enviar reporte",
  "Only signed-in users who certify they toured a home can review it.": "Solo los usuarios registrados que certifiquen haber visitado una casa pueden reseñarla.",

  // Sign-in
  "Sign in to iToured": "Iniciar sesión en iToured", "Post reviews of homes you've toured and keep track of them.": "Publique reseñas de las casas que visitó y lleve un registro de ellas.",
  "Name shown on reviews": "Nombre que aparece en las reseñas", "Email": "Correo electrónico", "Cancel": "Cancelar", "Continue": "Continuar",
  "Reviews show your first name and last initial. Your email is never shown publicly.": "Las reseñas muestran su nombre y la inicial de su apellido. Su correo nunca se muestra públicamente.",
  "Loading Google sign-in…": "Cargando el inicio de sesión de Google…", "Sign in to see your reviews": "Inicie sesión para ver sus reseñas",

  // Tour request form (consent must match what's recorded with the request)
  "A licensed local agent will reach out, usually within the hour.": "Un agente local con licencia se comunicará con usted, normalmente en menos de una hora.",
  "Your name": "Su nombre", "Mobile phone": "Teléfono celular", "Enter a 10-digit phone number": "Ingrese un número de teléfono de 10 dígitos",
  "When are you hoping to buy?": "¿Cuándo espera comprar?", "Choose…": "Elija…", "Within 3 months": "En menos de 3 meses", "3–6 months": "3 a 6 meses",
  "6–12 months": "6 a 12 meses", "Just browsing": "Solo estoy mirando", "Financing": "Financiamiento", "Pre-approved": "Preaprobado/a",
  "Paying cash": "Pago en efectivo", "Not yet pre-approved": "Aún sin preaprobación",
  "Are you already working with a real estate agent?": "¿Ya trabaja con un agente inmobiliario?", "No": "No", "Yes": "Sí",
  "Thanks! Please contact your own agent to tour this home; they can schedule it for you.": "¡Gracias! Comuníquese con su propio agente para visitar esta casa; él o ella puede programarla.",
  "Message (optional)": "Mensaje (opcional)", "Send request": "Enviar solicitud", "Leave this empty": "Deje esto vacío",
  "I agree that LoKation Real Estate, or a licensed agent it refers me to, may contact me about this request by phone, text (including automated texts) or email. Consent isn't required to buy anything. Message and data rates may apply; reply STOP to opt out.":
    "Acepto que LoKation Real Estate, o un agente con licencia al que me refiera, se comunique conmigo sobre esta solicitud por teléfono, mensaje de texto (incluidos mensajes automatizados) o correo electrónico. Este consentimiento no es necesario para comprar. Pueden aplicarse cargos por mensajes y datos; responda STOP para dejar de recibir mensajes.",
  "If you're referred to another agent, LoKation may receive a referral fee. It doesn't change what you pay.":
    "Si se le refiere a otro agente, LoKation puede recibir una comisión por referido. Eso no cambia lo que usted paga.",
  "Thanks! A local agent will be in touch soon.": "¡Gracias! Un agente local se comunicará con usted pronto.",

  // Look up, saved, misc
  "Look up any home": "Busque cualquier casa", "Find a home": "Buscar una casa", "e.g. 523 Jackson Ave, Greenacres": "p. ej. 523 Jackson Ave, Greenacres",
  "Any home in Florida, for sale or not.": "Cualquier casa en Florida, esté en venta o no.", "Enter an address": "Escriba una dirección", "Homes with tour reviews": "Casas con reseñas de visitas", "Est. tax (current owner)": "Impuesto est. (dueño actual)", "Est. tax after a sale": "Impuesto est. tras una venta", "Tour reviews, property taxes and county records for any home in Florida.": "Reseñas de visitas, impuestos y registros del condado de cualquier casa en Florida.",
  "Which home did you tour?": "¿Qué casa visitó?", "Enter the address and tell the next buyer what the photos didn't show.": "Escriba la dirección y cuéntele al próximo comprador lo que las fotos no mostraban.",
  "Find the home": "Buscar la casa", "Write a review": "Escribir una reseña", "Homes for sale": "Casas en venta", "Which address?": "¿Qué dirección?",
  "Loading county records…": "Cargando los registros del condado…", "Finish your review": "Terminar su reseña", "You started a review of": "Empezó una reseña de",
  "County records for this home aren't available right now. You can still write a review.": "Los registros del condado de esta casa no están disponibles ahora mismo. Igual puede escribir una reseña.",
  "We couldn't find that address. Check the spelling, or include the city and ZIP.": "No encontramos esa dirección. Revise la ortografía o incluya la ciudad y el código postal.",
  "iToured covers homes in Florida.": "iToured cubre casas en Florida.",
  "See tour reviews, property taxes, sale history and county records for any home, whether it's for sale or not. Toured a home? You can review it here too.":
    "Vea reseñas de visitas, impuestos, historial de ventas y registros del condado de cualquier casa, esté en venta o no. ¿Visitó una casa? También puede reseñarla aquí.",
  "← Look up another home": "← Buscar otra casa", "Which unit?": "¿Qué unidad?", "See the full iToured listing ↗": "Ver el anuncio completo en iToured ↗",
  "Nothing saved yet": "Aún no hay nada guardado", "Tap the heart on any home to keep it here.": "Toque el corazón en cualquier casa para guardarla aquí.",
  "Browse homes": "Ver casas", "Open a home you've toured and choose “I toured this home”.": "Abra una casa que visitó y elija “Visité esta casa”.",
  "That home is no longer available.": "Esa casa ya no está disponible.", "This home is no longer available.": "Esta casa ya no está disponible.",
  "It went off-market, so it's been removed from search.": "Salió del mercado, así que se quitó de la búsqueda.",
  "Enter an amount like 450k, $1.2M or 3,000": "Ingrese una cantidad como 450k, $1.2M o 3,000", "Couldn't load listings": "No se pudieron cargar los anuncios", "Homes aren't loading right now": "Las casas no se están cargando en este momento", "Check your connection, then try again.": "Revise su conexión e inténtelo de nuevo.", "Try again": "Intentar de nuevo",
  "Reading your request…": "Leyendo su búsqueda…", "Simple phrase search, not AI: it knows common requests (beds, baths, price, HOA, home type, city, popular features) and can miss or misread others. Check the filters and adjust if needed.": "Búsqueda simple por frases, no IA: conoce las búsquedas comunes (habitaciones, baños, precio, HOA, tipo de casa, ciudad, características populares) y puede pasar por alto o malinterpretar otras. Revise los filtros y ajústelos si hace falta.", "iToured was just updated, so the page reloaded to apply your search.": "iToured se acaba de actualizar, así que la página se recargó para aplicar su búsqueda.", "Searching for:": "Buscando:", "Couldn't apply:": "No se pudo aplicar:",
  "No homes matched everything, so these were left out:": "Ninguna casa cumplía todo, así que se omitió:",
  "iToured can't search by who lives in an area or by how safe it is. Try home features, price and location instead.":
    "iToured no busca según quién vive en una zona ni según su seguridad. Pruebe con características, precio y ubicación.",
  "Save home": "Guardar casa", "Remove from saved": "Quitar de guardadas", "View all photos full screen": "Ver todas las fotos en pantalla completa",
  "Toured this home? Share what the listing doesn't tell you.": "¿Visitó esta casa? Cuente lo que el anuncio no dice.",
  "Thanks — you've reviewed this home.": "Gracias, ya reseñó esta casa.", "I toured this home": "Visité esta casa", "View your review": "Ver su reseña",
  "Annual taxes per the listing": "Impuestos anuales según el anuncio", "Estimate from county taxable value": "Estimado según el valor imponible del condado",
  "Certified tour": "Visita certificada", "Sample": "Muestra", "Helpful": "Útil",
  "Open house": "Casa abierta", "Builder / model tour": "Visita de constructor o casa modelo", "Private showing with an agent": "Visita privada con un agente", "Status": "Estado", "Type": "Tipo", "Updated": "Actualizado", "Map unavailable.": "Mapa no disponible.",
};

// Text with numbers or names in it: [pattern, replacement]. Applied to whole text pieces only.
const COUNT_NOTES = {
  "school data unavailable right now": "los datos de escuelas no están disponibles ahora",
  "park and traffic data isn't available yet": "los datos de parques y tráfico aún no están disponibles",
};
const LEVEL_ES = { Visitor: "Visitante", Scout: "Explorador", Contributor: "Colaborador", "Top Reviewer": "Reseñador destacado" };
// Public records we may not have for a home (js/app.js DATA_NAMES), singly or "a or b".
const ES_VIEW = { Garden: "jardín", Water: "agua", Other: "otra", Pool: "piscina", Ocean: "océano", Lake: "lago", Intracoastal: "Intracostero", Canal: "canal", Bay: "bahía", Skyline: "horizonte urbano", "Golf Course": "campo de golf", "Direct Ocean": "frente al océano", City: "ciudad", Pond: "estanque", River: "río", Beach: "playa", Preserve: "reserva natural", Clubhouse: "casa club", Lagoon: "laguna", Tennis: "tenis", Marina: "marina" };
const ES_DATA = { "school grades": "calificaciones de escuelas", "flood zones": "zonas de inundación", "park and road data": "datos de parques y tráfico", "sale dates": "fechas de venta" };
const esData = (k) => k.split(" or ").map((x) => ES_DATA[x] || x).join(" o ");
export const PATTERNS = [
  // My tours (js/tours.js)
  [/^(\d+) homes? toured$/, (m, n) => `${n} casa${n === "1" ? " visitada" : "s visitadas"}`], [/^(\d+) homes picked$/, "$1 casas elegidas"], [/^Toured ([^·]*\d{4})$/, "Visitada el $1"],
  [/^Compare up to (\d+) homes at a time$/, "Compare hasta $1 casas a la vez"], [/^(\d) of 5 stars$/, "$1 de 5 estrellas"],
  [/^Open (today|\S+) (\d.*[ap]m)$/, (m, day, t) => `Casa abierta ${day === "today" ? "hoy" : day} ${t}`],
  [/^See ([\d,]+) homes?$/, (m, n) => `Ver ${n} ${n === "1" ? "casa" : "casas"}`],
  [/^([\d,]+) homes?$/, (m, n) => `${n} ${n === "1" ? "casa" : "casas"}`],
  // the result count with its extra notes, e.g. "57041 homes · 22 with tour reviews"
  [/^([\d,]+) homes?((?: · .+)+)$/, (m, n, rest) => [`${n} ${n === "1" ? "casa" : "casas"}`, ...rest.split(" · ").filter(Boolean).map((x) => COUNT_NOTES[x] || x.replace(/^([\d,]+) with tour reviews$/, "$1 con reseñas de visitas"))].join(" · ")],
  [/^(\d+)\+ photos$/, "$1+ fotos"],
  [/^Homes matching "(.+)"$/, 'Casas que coinciden con "$1"'],
  [/^Lot under (.+)$/, (m, a) => `Terreno de menos de ${a.replace(/ sq ?ft$/, " pies²")}`],
  [/^Lot (.+)\+$/, (m, a) => `Terreno de ${a.replace(/ sq ?ft$/, " pies²")} o más`],
  [/^Lot (.+)–(.+)$/, (m, a, b) => { const t = (v) => v === "Any" ? "Cualquiera" : v.replace(/ sq ?ft$/, " pies²"); return `Terreno ${t(a)}–${t(b)}`; }],
  [/^(.+) County homes for sale$/, "Casas en venta en el condado de $1"],
  [/^(.+) homes for sale$/, (m, x) => (x === "South Florida" ? "Casas en venta en el sur de la Florida" : `Casas en venta en ${x}`)],
  [/^Keyword: (.+)$/, "Palabra clave: $1"],
  [/^(.+) \(optional\)$/, (m, x) => `${ES[x] || x} (opcional)`],
  [/^(\d+)\/(\d+) optional$/, "$1/$2 opcionales"],
  [/^(\d+) points? for each published tour review\.$/, "$1 puntos por cada reseña de visita publicada."],
  [/^\+(\d+) when you rate every category and fill in “What you liked” or “Watch out for”\.$/, "+$1 si califica todas las categorías y completa “Lo que le gustó” o “Tenga en cuenta”."],
  [/^\+(\d+) for the first review of a home, once it has been up 3 days\.$/, "+$1 por la primera reseña de una vivienda, después de 3 días publicada."],
  [/^\+(\d+) for each Helpful vote from another buyer, up to (\d+) per review\.$/, "+$1 por cada voto de Útil de otro comprador, hasta $2 por reseña."],
  [/^Your reviews helped other buyers (\d+) times?\.$/, (m, n) => `Sus reseñas ayudaron a otros compradores ${n} ${n === "1" ? "vez" : "veces"}.`],
  [/^(\d+) more reviews? to reach (.+)$/, (m, n, L) => `${n === "1" ? "1 reseña más" : n + " reseñas más"} para llegar a ${LEVEL_ES[L] || L}`],
  [/^(\d+) more reviews? and (\d+) more Helpful votes? to reach (.+)$/, (m, n, h, L) => `${n === "1" ? "1 reseña más" : n + " reseñas más"} y ${h === "1" ? "1 voto de Útil más" : h + " votos de Útil más"} para llegar a ${LEVEL_ES[L] || L}`],
  [/^(\d+) more Helpful votes? to reach (.+)$/, (m, h, L) => `${h === "1" ? "1 voto de Útil más" : h + " votos de Útil más"} para llegar a ${LEVEL_ES[L] || L}`],
  [/^You reached (.+)! See your progress in My reviews\.$/, (m, L) => `¡Llegó al nivel ${LEVEL_ES[L] || L}! Vea su avance en Mis reseñas.`],
  [/^New badges?: (.+)$/, (m, list) => { const parts = list.split(", ").map((x) => { const [i, ...b] = x.split(" "); return `${i} ${ES[b.join(" ")] || b.join(" ")}`; });
    return `${parts.length === 1 ? "Nueva insignia" : "Nuevas insignias"}: ${parts.join(", ")}`; }],
  [/^Levels: (.+)\.$/, (m, list) => "Niveles: " + list.replace(/([A-Za-z][A-Za-z ]*) \(([^)]+)\)/g, (x, L, a) => `${LEVEL_ES[L.trim()] || L} (${ES[a] || a})`) + "."],
  [/^(\d+) reviews in 24 hours \(latest (.+)\) · (\d+) in all$/, "$1 reseñas en 24 horas (la última: $2) · $3 en total"],
  [/^(\d+) saved · stored in this browser( · (\d+) no longer for sale)?$/, (m, n, g, k) => `${n} guardadas · en este navegador${g ? ` · ${k} ya no están a la venta` : ""}`],
  [/^(\d+) saved · kept on your account( · (\d+) no longer for sale)?$/, (m, n, g, k) => `${n} guardadas · en su cuenta${g ? ` · ${k} ya no están a la venta` : ""}`],
  [/^Photo (\d+) of (\d+), (.+)$/, "Foto $1 de $2, $3"],
  [/^Saved homes \((\d+)\)$/, "Casas guardadas ($1)"],
  [/^Show all (\d+) counties$/, "Mostrar los $1 condados"],
  [/^Within (.+) of a park$/, "A menos de $1 de un parque"],
  [/^· ([\d.,]+ (?:mi|ft)) away$/, "· a $1"],
  [/^About ([\d,]+) cars a day · ([\d.,]+ (?:mi|ft)) away$/, "Unos $1 autos al día · a $2"],
  [/^Nearest busy road \(([\d,]+)\+ cars a day\)$/, "Vía con mucho tráfico más cercana ($1+ autos al día)"],
  [/^([\d,]+) homes? · park and traffic data isn't available yet$/, "$1 casas · los datos de parques y tráfico aún no están disponibles"],
  [/^Down payment \(([\d.,]+)%\)$/, "Pago inicial ($1 %)"],
  [/^Est\. (\$[\d,]+)\/mo$/, "Est. $1/mes"],
  [/^Est\. (\$[\d,]+)\+\/mo$/, "Est. $1+/mes"],
  [/^Loading all ([\d,]+) homes…$/, "Cargando las $1 casas…"],
  [/^Showing ([\d,]+) of ([\d,]+) homes$/, "Mostrando $1 de $2 casas"],
  [/^([\d,]+) of the first ([\d,]+) homes$/, "$1 de las primeras $2 casas"],
  [/^The listing gives an HOA fee of \$([\d,]+) a month, which looks too high for this home \(maybe a yearly fee, or a typo\)\. The monthly cost estimate leaves it out\.$/, "El anuncio indica una cuota de HOA de $$$1 al mes, que parece demasiado alta para esta casa (quizás es una cuota anual o un error). El costo mensual estimado no la incluye."],
  [/^The listing gives ([\d,]+) sqft of living area for (\d+) bedrooms?, which looks too small\.$/, (m, a, b) => `El anuncio indica ${a} pies² de área habitable para ${b} habitaci${b === "1" ? "ón" : "ones"}, lo que parece muy poco.`],
  [/^The listing gives ([\d,]+) sqft of living area, which looks too small\.$/, "El anuncio indica $1 pies² de área habitable, lo que parece muy poco."],
  [/^The listing says it was built in (\d+)\.$/, "El anuncio dice que se construyó en $1."],
  [/^The listing puts the unit on floor (\d+) of a building with (\d+) stor(?:y|ies), so one of them is wrong\. This home isn't used in floor searches\.$/,
    (m, f, n) => `El anuncio pone la unidad en el piso ${f} de un edificio de ${n} piso${n === "1" ? "" : "s"}, así que uno de los dos está mal. Esta casa no se usa en las búsquedas por piso.`],
  [/^The description gives an auction date of (.+), which has passed, but the home is still listed\. Ask whether it sold or the auction moved\.$/,
    "La descripción da como fecha de la subasta el $1, que ya pasó, pero la casa sigue anunciada. Pregunte si se vendió o si cambió la subasta."],
  [/^From the listing description: ([\s\S]+) Ask the listing agent what's due at closing and whether any of it is refundable\.$/,
    "Según la descripción del anuncio: $1 Pregunte al agente del anuncio qué se paga al cierre y si algo es reembolsable."],
  [/^(\d+) homes? (?:has|have) tour reviews so far\. Try removing other filters\.$/, (m, n) => `${n} casa${n === "1" ? " tiene" : "s tienen"} reseñas de visitas por ahora. Pruebe a quitar otros filtros.`],
  [/^(\$[\d,]+)\/mo$/, "$1/mes"],
  [/^(\$[\d,]+)\/yr$/, "$1/año"],
  [/^New · (\d+)d$/, "Nuevo · $1 d"], [/^New · today$/, "Nuevo · hoy"],
  [/^(Principal & interest|Property tax|Home insurance|Flood insurance|HOA|Lot rent): (\$[\d,]+)$/, (m, k, v) => `${ES[k] || k}: ${v}`],
  [/^We couldn't match this listing to its county parcel automatically( \(condo units are sometimes recorded differently by the county\))?\. You can look it up by address:$/,
    (m, c) => `No pudimos relacionar este anuncio con su parcela del condado automáticamente${c ? " (a veces el condado registra los condominios de otra forma)" : ""}. Puede buscarla por dirección:`],
  [/^([A-Za-z ]+(?:, ?[A-Za-z ]+)*) view$/, (m, v) => { const t = v.split(/, ?/).map((x) => ES_VIEW[x]); return t.every(Boolean) ? `Vista: ${t.join(", ")}` : m; }],
  [/^just now$/, "ahora mismo"], [/^(\d+) min ago$/, "hace $1 min"], [/^(\d+) hr ago$/, "hace $1 h"],
  [/^([\d,]+) (?:more )?homes? match(?:es)? your other filters, but we don't have (.+) for (?:it|them)\.$/, (m, n, k) => `${n} casa${n === "1" ? " cumple" : "s cumplen"} sus otros filtros, pero no tenemos ${esData(k)}.`],
  [/^We can't check (.+) here$/, (m, k) => `Aquí no tenemos ${esData(k)}`],
  [/^· list price is (\d+)% (above|below)$/, (m, n, w) => `· el precio de venta está un ${n} % por ${w === "above" ? "encima" : "debajo"}`],
  [/^(.+)'s tax site opens to a search: paste parcel$/, "El sitio de impuestos de $1 se abre en una búsqueda: pegue la parcela"],
  [/^(\d+)% below area$/, "$1 % bajo la zona"],
  [/^(\d+)% above area$/, "$1 % sobre la zona"],
  [/^Courtesy of (.+)$/, "Cortesía de $1"], [/^(\d+) of (\d+)$/, "$1 de $2"],
  [/^Mentions “(.+)” first$/, "Primero las que mencionan “$1”"],
  [/^Mentions (.+)$/, "Menciona: $1"],
  [/^Shown first: homes whose description mentions (.+)\. Nothing else is hidden; check each listing\.$/, "Primero: casas cuya descripción menciona $1. No se oculta ninguna otra; revise cada anuncio."],
  [/^Within (\d+) min (drive|bike ride|walk) of (.+)$/, (m, n, mode, p) => `A ${n} min ${{ drive: "en carro", "bike ride": "en bicicleta", walk: "a pie" }[mode]} de ${p}`],
  [/^Zone X \(shaded\) · moderate risk \(0\.2% annual chance\) · outside the special flood hazard areas$/, "Zona X (sombreada) · riesgo moderado (0,2 % anual) · fuera de las zonas especiales de riesgo"],
  [/^Zone X · minimal risk · outside FEMA's special flood hazard areas$/, "Zona X · riesgo mínimo · fuera de las zonas especiales de riesgo de FEMA"],
  [/^Zone ([A-Z0-9]+) · high risk · flood insurance is usually required with a mortgage$/, "Zona $1 · riesgo alto · con hipoteca normalmente se exige seguro de inundación"],
  [/^Zone D · undetermined risk$/, "Zona D · riesgo no determinado"],
  [/^no (.+) \(the site can't exclude that\)$/, "sin $1 (el sitio no puede excluir eso)"],
  [/^Zoned: A-rated (elementary|middle|high|schools)$/, (m, l) => `Zona: ${{ elementary: "primaria A", middle: "intermedia A", high: "superior A", schools: "escuelas A" }[l]}`],
  [/^Zoned: A\/B-rated (elementary|middle|high|schools)$/, (m, l) => `Zona: ${{ elementary: "primaria A/B", middle: "intermedia A/B", high: "superior A/B", schools: "escuelas A/B" }[l]}`],
  [/^Zoned for an A-rated (elementary|middle|high) school$/, (m, l) => `Asignada a una escuela ${{ elementary: "primaria", middle: "intermedia", high: "superior" }[l]} con calificación A`],
  [/^Zoned for an A- or B-rated (elementary|middle|high) school$/, (m, l) => `Asignada a una escuela ${{ elementary: "primaria", middle: "intermedia", high: "superior" }[l]} con calificación A o B`],
  [/^Zoned for A-rated elementary, middle and high schools$/, "Asignada a escuelas primaria, intermedia y superior con calificación A"],
  [/^([\d,]+) homes? · school data unavailable right now$/, "$1 casas · datos escolares no disponibles ahora"],
  [/^Public schools this home's map location is zoned for, from (.+)'s attendance zones, with (\d{4}|the latest) Florida Department of Education school grades \(A to F\)\. Zones can change, and magnet, choice and charter schools enroll differently: confirm the assigned schools with the district before you buy\.$/,
    "Escuelas públicas que corresponden a la ubicación de esta casa en el mapa, según las zonas de asistencia de $1, con las calificaciones escolares ($2) del Departamento de Educación de Florida (de A a F). Las zonas pueden cambiar, y las escuelas magnet, de elección y chárter inscriben de otra forma: confirme las escuelas asignadas con el distrito antes de comprar."],
  [/^(\d+) days on market$/, "$1 días en el mercado"],
  [/^Any – (\$[\d.,]+[KM]?)$/, "Hasta $1"],
  [/^(\$[\d.,]+[KM]?) – Any$/, "Desde $1"],
  [/^Unclear\. The listing says ([\d,.]+) acres, which doesn't fit the price \(likely an entry error\)\. Check the county record on this page, or ask the listing agent\.$/,
    "No está claro. El anuncio indica $1 acres, lo que no corresponde al precio (probablemente un error de captura). Consulte el registro del condado en esta página o pregunte al agente del anuncio."],
  [/^([\d.]+) acres \(([\d,]+) sqft\)$/, "$1 acres ($2 pies²)"],
  [/^(\d+)\+ beds$/, "$1+ hab."],
  [/^(\d+)\+ baths$/, "$1+ baños"],
  [/^(\d+)\+ bd$/, "$1+ hab."],
  [/^(\d+) homes at this address$/, "$1 casas en esta dirección"],
  [/^(\d+) homes at this spot$/, "$1 casas en este punto"],
  [/^☰ List (\d+) homes?$/, (m, n) => `☰ Ver ${n} ${n === "1" ? "casa" : "casas"}`], [/^Map group \((\d+)\)$/, "Grupo del mapa ($1)"],
  [/^Map group: (\d+) homes?$/, (m, n) => `Grupo del mapa: ${n} ${n === "1" ? "casa" : "casas"}`],
  [/^← All (\d+) homes here$/, "← Las $1 casas de aquí"],
  [/^(\d+)\+ ba$/, "$1+ baños"],
  [/^≤ (\d+) min drive$/, "≤ $1 min en auto"],
  [/^≤ (\d+) min bike ride$/, "≤ $1 min en bicicleta"],
  [/^≤ (\d+) min walk$/, "≤ $1 min a pie"],
  [/^≤ (\d+) min drive to (.+)$/, "≤ $1 min en auto a $2"],
  [/^≤ (\d+) min bike ride to (.+)$/, "≤ $1 min en bicicleta a $2"],
  [/^≤ (\d+) min walk to (.+)$/, "≤ $1 min a pie a $2"],
  [/^(\d+) photos?$/, "$1 fotos"],
  [/^(\d+) \/ (\d+) · View all$/, "$1 / $2 · Ver todas"],
  [/^Toured (.+?) · (.+?) · Posted (.+)$/, (m, d, how, rest) => `Visitada el ${d} · ${ES[how] || how} · Publicada el ${rest}`],
  [/^👍 Helpful( \(\d+\))?$/, "👍 Útil$1"],
  [/^Last (\d+) days$/, "Últimos $1 días"],
  [/^About (\d+) ft above sea level$/, "Unos $1 pies sobre el nivel del mar"],
  [/^· listing says ([\d,]+)$/, "· el anuncio dice $1"],
  [/^About (\$[\d,]+)\/yr if it's your primary home \(homestead\)$/, "Unos $1/año si es su vivienda principal (homestead)"],
  [/^(\d{4}) county tax bill$/, "Factura de impuestos del condado de $1"],
  [/^(.+) · (with|no) homestead exemption$/, (m, note, w) => `${translate(note) ?? note} · ${w === "with" ? "con exención homestead" : "sin exención homestead"}`],
  [/^Rate: this week's average 30-year fixed rate, ([\d.]+)% \(Freddie Mac, week of (.+)\)\. Your rate depends on your credit and loan\.$/,
    "Tasa: el promedio de esta semana para una hipoteca fija a 30 años, $1 % (Freddie Mac, semana del $2). Su tasa depende de su crédito y del préstamo."],
  [/^Seller signals \((\d+)\)$/, "Señales del vendedor ($1)"],
  [/^Home type \((\d+)\)$/, "Tipo de vivienda ($1)"],
  [/^(\d+) counties$/, "$1 condados"],
  [/^· floor (\d+)$/, "· piso $1"], [/^Floor (\d+)\+$/, "Piso $1+"], [/^Floor (\d+) or lower$/, "Piso $1 o más bajo"],
  [/^Floor (\d+)–(\d+)$/, "Piso $1–$2"], [/^Floor (\d+)$/, "Piso $1"],
  [/^(.+) County$/, "Condado de $1"],
  [/^(Not last sold|Last sold) (.+)$/, (m, k, r) => `${k === "Last sold" ? "Última venta" : "Última venta no fue en"} ${r.replace(/ or later$/, " o después").replace(/ or earlier$/, " o antes")}`],
  [/^Sale dates on file for ([\d,]+) homes\.$/, "Fechas de venta registradas para $1 casas."],
  // Phrase search ("Searching for: …") and chips
  [/^Built (\d{4}|…)–(\d{4}|…)$/, "Construida $1–$2"], [/^Built in (\d{4})$/, "Construida en $1"],
  [/^Built (\d{4}) or later$/, "Construida en $1 o después"], [/^Built (\d{4}) or earlier$/, "Construida en $1 o antes"],
  [/^Lot under (.+)$/, (m, a) => `Terreno de menos de ${a.replace(/ sq ?ft$/, " pies²").replace(/ acres?$/, " acres")}`],
  [/^([\d,]+)–([\d,]+) sq ft$/, "$1–$2 pies²"], [/^([\d,]+)\+ sq ft$/, "$1+ pies²"], [/^Up to ([\d,]+) sq ft$/, "Hasta $1 pies²"],
  [/^([\d.]+)\+ star tour reviews$/, "Reseñas de visitas de $1+ estrellas"], [/^([\d.]+)\+ ★ tours$/, "Visitas de $1+ ★"],
  [/^([\d.]+) mi away$/, "A $1 mi"], [/^\((\d+) tours?\)$/, (m, n) => `(${n} visita${n === "1" ? "" : "s"})`],
  [/^\((\d+) certified tours?\)$/, (m, n) => `(${n} visita${n === "1" ? "" : "s"} certificada${n === "1" ? "" : "s"})`],
  [/^(\d+) certified tours?$/, (m, n) => `${n} visita${n === "1" ? "" : "s"} certificada${n === "1" ? "" : "s"}`],
  [/^Listed in the last (\d+) days?$/, "Publicadas en los últimos $1 días"], [/^≤ (\d+) days listed$/, "≤ $1 días publicada"],
  [/^([\d.]+)% down$/, "$1 % de inicial"], [/^([\d.]+)% rate$/, "Tasa de $1 %"],
];

/** Spanish for a piece of text the site wrote itself, or null if there's none. */
export function translate(text) {
  const t = text.replace(/\s+/g, " ").trim();
  if (!t) return null;
  if (ES[t] != null) return ES[t];
  for (const [re, rep] of PATTERNS) if (re.test(t)) return t.replace(re, rep);
  return null;
}

/** Translates the text and labels under `root` (in place), skipping translate="no" content. */
export function translateTree(root) {
  if (!isEs || !root) return;
  const skip = (el) => el && el.closest && el.closest('[translate="no"], script, style, textarea, .admin-wrap, #view-admin');
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n);
  for (const n of nodes) {
    if (skip(n.parentElement)) continue;
    const es = translate(n.nodeValue);
    // Only when it changes: words spelled the same in both languages ("No", "HOA") would loop.
    if (es != null && es !== n.nodeValue.trim()) n.nodeValue = n.nodeValue.replace(/\S[\s\S]*\S|\S/, es);
  }
  const els = root.querySelectorAll ? [root, ...root.querySelectorAll("[placeholder],[aria-label],[title],option")] : [];
  for (const el of els) {
    if (!el.getAttribute || skip(el)) continue;
    for (const a of ["placeholder", "aria-label", "title"]) {
      const v = el.getAttribute(a);
      const es = v && translate(v);
      if (es != null && es !== v) el.setAttribute(a, es);
    }
  }
}

/** Translates the page now and everything the app adds later. */
export function startTranslating() {
  if (!isEs) return;
  document.documentElement.lang = "es";
  // The visitor chose Spanish: stop Chrome offering to translate the page back to English.
  document.documentElement.classList.add("notranslate");
  if (!document.querySelector('meta[name="google"]')) document.head.insertAdjacentHTML("beforeend", '<meta name="google" content="notranslate">');
  translateTree(document.body);
  new MutationObserver((muts) => {
    for (const m of muts) {
      if (m.type === "characterData") { translateTree(m.target.parentElement || m.target); continue; }
      for (const n of m.addedNodes) {
        if (n.nodeType === 1) translateTree(n);
        else if (n.nodeType === 3 && n.parentElement) translateTree(n.parentElement);
      }
    }
  }).observe(document.body, { childList: true, subtree: true, characterData: true });
}
