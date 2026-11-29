#!/usr/bin/env python3
"""Genera data/dishes.json y data/dishes_index.json desde data/src/dishes_<cat>.json y data/foods.json.
Calcula macros por porción y por 100 g, y valida todo (ids de alimentos, gramos, alias únicos).
Uso: python3 tools/build_dishes.py [--check-only] [--show] [cat ...]"""
import json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CATS = [("antojitos", "anto", "Antojitos y tacos"), ("guisos", "guis", "Guisos y platos fuertes mexicanos"),
        ("desayunos_fonda", "dfon", "Desayunos de fonda"), ("mariscos", "mar", "Mariscos"),
        ("comida_rapida", "rap", "Comida rápida"), ("asiatica_rest", "asr", "Asiática de restaurante"),
        ("italiana_rest", "itr", "Italiana de restaurante"), ("internacional", "int", "Internacional"),
        ("bebidas", "beb", "Bebidas"), ("postres_pan", "ppan", "Postres y pan dulce"),
        ("snacks_empaque", "semp", "Snacks y productos empacados"), ("saludable_rest", "srest", "Saludable de restaurante")]
TARGET = 100

def load(p):
    with open(p, encoding="utf-8") as f: return json.load(f)

def norm(s):
    s = str(s).lower()
    for a, b in zip("áéíóúüñ", "aeiouun"): s = s.replace(a, b)
    return re.sub(r"[^a-z0-9]+", " ", s).strip()

def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    check_only = "--check-only" in sys.argv
    show = "--show" in sys.argv  # imprime gramos y macros por porción de cada platillo para revisarlos
    foods = {f["id"]: f for f in load(os.path.join(ROOT, "data", "foods.json"))}
    errors, out, cats_out = [], [], []
    seen_ids, seen_names = set(), {}
    for cat, pre, cname in CATS:
        if args and cat not in args: continue
        p = os.path.join(ROOT, "data", "src", f"dishes_{cat}.json")
        if not os.path.exists(p): errors.append(f"{cat}: falta {p}"); continue
        items = load(p)
        if len(items) != TARGET: errors.append(f"{cat}: {len(items)} platillos (se esperan {TARGET})")
        for d in items:
            did = d.get("id", "?"); where = f"{cat}/{did}"
            for k in ("id", "name", "aliases", "portion", "ingredients", "tags"):
                if k not in d: errors.append(f"{where}: falta {k}")
            if not str(did).startswith(pre + "_"): errors.append(f"{where}: el id debe empezar con {pre}_")
            if did in seen_ids: errors.append(f"{where}: id repetido")
            seen_ids.add(did)
            names = [d.get("name", "")] + list(d.get("aliases", []))
            if not d.get("aliases"): errors.append(f"{where}: sin alias")
            for i, n in enumerate(names):
                k = norm(n)
                if not k: errors.append(f"{where}: nombre o alias vacío"); continue
                if k in seen_names and seen_names[k] != did:
                    # un alias puede repetirse dentro del mismo platillo, no entre platillos
                    errors.append(f"{where}: '{n}' ya se usa en {seen_names[k]}")
                seen_names.setdefault(k, did)
            por = d.get("portion") or {}
            if not por.get("name") or not isinstance(por.get("count", 1), (int, float)) or por.get("count", 1) <= 0:
                errors.append(f"{where}: porción inválida {por}")
            tot = dict(kcal=0.0, p=0.0, c=0.0, f=0.0, fiber=0.0); g_tot = 0.0
            ings = d.get("ingredients", [])
            if not ings: errors.append(f"{where}: sin ingredientes")
            for ing in ings:
                fd = foods.get(ing.get("food")); g = ing.get("g", 0)
                if fd is None: errors.append(f"{where}: alimento desconocido '{ing.get('food')}'"); continue
                if not isinstance(g, (int, float)) or g <= 0 or g > 1500: errors.append(f"{where}: gramos inválidos {g} en {ing.get('food')}"); continue
                g_tot += g
                for k in tot: tot[k] += fd.get(k, 0) * g / 100
            if g_tot <= 0: continue
            lo = 0 if cat == "bebidas" else 5  # agua mineral, café negro o refresco sin azúcar tienen 0 kcal de verdad
            if not lo <= tot["kcal"] <= 2500: errors.append(f"{where}: {round(tot['kcal'])} kcal por porción (fuera de {lo}–2500)")
            o = dict(d); o["cat"] = cat
            o["portion_g"] = round(g_tot)
            o["per_portion"] = {k: (round(v) if k == "kcal" else round(v, 1)) for k, v in tot.items()}
            o["per_100g"] = {k: round(v * 100 / g_tot, 1) for k, v in tot.items()}
            out.append(o)
            if show:
                pp = o["per_portion"]
                print(f"{did:38} {str(por.get('count', 1)) + ' ' + str(por.get('name', '')):22} {o['portion_g']:5} g "
                      f"{pp['kcal']:5} kcal  P {pp['p']:5}  C {pp['c']:5}  G {pp['f']:5}  {d.get('name', '')}")
        cats_out.append({"id": cat, "prefix": pre, "name": cname, "count": len(items)})
    for e in errors: print("ERROR", e)
    print(f"{len(out)} platillos, {len(errors)} errores")
    if errors or check_only or args: sys.exit(1 if errors else 0)
    with open(os.path.join(ROOT, "data", "dishes.json"), "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    with open(os.path.join(ROOT, "data", "dishes_index.json"), "w", encoding="utf-8") as f:
        json.dump([[d["id"], d["name"], "|".join(d["aliases"]), d["portion"]["name"]] for d in out], f, ensure_ascii=False, separators=(",", ":"))
    with open(os.path.join(ROOT, "data", "dish_categories.json"), "w", encoding="utf-8") as f:
        json.dump(cats_out, f, ensure_ascii=False, indent=1)
    print("escrito data/dishes.json, data/dishes_index.json y data/dish_categories.json")

if __name__ == "__main__":
    main()
