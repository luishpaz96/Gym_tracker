// Aviso de privacidad (Cuenta → "Aviso de privacidad"). Solo texto; se pinta con textContent.
import { el, openSheet } from './ui.js';

export const PRIVACY_SECTIONS = [
  ['Qué datos guardamos', 'Tu correo (para iniciar sesión), tu perfil (edad, sexo, estatura, peso, meta, días de entreno, horarios), tus entrenamientos, comidas, peso corporal, productos que guardas y tus preferencias. Nada más.'],
  ['Dónde se guardan', 'En tu teléfono (para usar la app sin internet) y en la base de datos de la app en Supabase, protegida para que cada cuenta solo pueda ver sus propios datos. Todo viaja cifrado (HTTPS). Tu contraseña la maneja el sistema de inicio de sesión y nunca la vemos.'],
  ['Escáner de platillos (IA)', 'Si usas "Foto del platillo", "Leer con IA" o "Describir con IA", la foto o el texto se envía a Google Gemini solo para analizarla. En el plan gratuito, Google puede usar lo que se le envía para mejorar sus productos. La app no guarda la foto. Si no quieres esto, usa el buscador de Platillos o el escáner de etiquetas.'],
  ['Rutina, análisis y recetas con IA', 'Si usas "Crear receta con IA" (Recetas), se envían a Google Gemini los ingredientes que escribas, los básicos que marques y tus metas de calorías y proteína por comida. Si usas "Rutina con IA" (Track) o "Análisis con IA" (Summary), se envía a Google Gemini un resumen de tus datos: edad, sexo, estatura, peso y meta, tus series y pesos recientes, tus promedios de calorías y macros (por día y por comida), lo que registraste en Comida en las últimas 2 semanas (nombre de cada alimento y sus calorías y macros) para aconsejarte qué comer, y lo que escribas en la indicación opcional. No se envían tu nombre ni tu correo. Aplica lo mismo del plan gratuito de Google.'],
  ['Evaluar técnica con IA', 'Si usas "Evaluar técnica" (Track), tu video no sale de tu teléfono: la app toma algunos cuadros (fotos, sin audio) y solo esos se envían a Google Gemini junto con el ejercicio, tu última serie (peso y repeticiones), tu peso corporal si el ejercicio lo usa y lo que escribas en la nota. Ni el video ni los cuadros se guardan; en tu teléfono queda solo el texto de la evaluación. Aplica lo mismo del plan gratuito de Google.'],
  ['Etiquetas y códigos de barras', 'La lectura de etiquetas se hace dentro de tu teléfono; la foto no sale de él. Del código de barras solo se envía el número a Open Food Facts (base de datos abierta) para buscar el producto.'],
  ['Notificaciones', 'Si las activas, se guarda la dirección de notificaciones de tu teléfono y tu zona horaria para mandarte los avisos a tiempo. Puedes desactivarlas cuando quieras y esa dirección se borra.'],
  ['Lo que no hacemos', 'No hay anuncios, no vendemos ni compartimos tus datos, y no usamos rastreadores. Las fotos de los ejercicios y recetas se cargan de sitios públicos (jsDelivr, Wikimedia), que solo ven la petición de la imagen.'],
  ['Tus derechos', 'Puedes descargar todos tus datos (Exportar mis datos) y borrar tu cuenta en cualquier momento desde la Zona de peligro: se elimina todo de forma permanente.'],
];

export function openPrivacy() {
  const sh = openSheet('Aviso de privacidad');
  for (const [h, t] of PRIVACY_SECTIONS) sh.body.append(el('h3', { class: 'sub', text: h }), el('p', { class: 'muted', text: t }));
  return sh;
}
