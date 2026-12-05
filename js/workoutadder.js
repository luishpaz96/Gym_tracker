// Puente entre la ficha del ejercicio y la sesión de Track: mientras Track está en pantalla, registra cómo
// agregar un ejercicio; la ficha muestra "Agregar a mi entrenamiento" sin tener que cerrarla primero.
let adder = null;
/** a = { active(): boolean, has(id): boolean, add(id): void } o null. */
export const setWorkoutAdder = (a) => { adder = a; };
export const workoutAdder = () => (adder && adder.active() ? adder : null);
