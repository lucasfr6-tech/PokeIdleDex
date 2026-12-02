# Prochaines mises à jour

Ce dossier sert à **préparer** les mises à jour avant leur sortie. Rien ici n'est chargé par le jeu : `index.html` ne lit aucun fichier de ce dossier.

## Comment s'en servir

- Un sous-dossier par mise à jour, nommé par sa date de sortie : `AAAA-MM-JJ/`.
- Dans chaque sous-dossier :
  - `PLAN.md` : le contenu prévu (Pokémon, escouades, façons de les obtenir, puissance, date et heure de sortie), et ce qui est validé ou pas.
  - `logo-<version>.png` : le logo de la mise à jour (teaser Discord et fenêtre « Prochaine mise à jour »).
  - `sprites/` : les sprites préparés (normal et `-shiny`), tirés du pack de sprites du propriétaire (`pokeIdleDex_Game.zip`).
- Le jour de la sortie, les sprites validés sont copiés dans `img/special/` et le code va dans `index.html`, en restant visible seulement pour le propriétaire (`x4Me()`) jusqu'à l'heure de sortie.

## Attention

Le dépôt est public : ces fichiers ne sont pas visibles dans le jeu, mais quelqu'un qui fouille le dépôt GitHub peut les voir.

## Mises à jour en préparation

- `2026-12-01/` : version 4.7.0, « La Nuit des Vœux ».
