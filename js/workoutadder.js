// Puente entre la ficha del ejercicio y la sesión de Track: mientras Track está en pantalla, registra cómo
// agregar un ejercicio; la ficha muestra "Agregar a mi entrenamiento" sin tener que cerrarla primero.
// Puede haber dibujos viejos de Track (p. ej. al sincronizar se vuelve a dibujar): solo cuenta el que está en pantalla.
const adders = [];
/** a = { active(): boolean, has(id): boolean, add(id): void }. */
export const setWorkoutAdder = (a) => { adders.push(a); if (adders.length > 5) adders.shift(); };
export const workoutAdder = () => { for (let i = adders.length - 1; i >= 0; i--) if (adders[i].active()) return adders[i]; return null; };
