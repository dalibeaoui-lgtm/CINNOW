// Recherche intelligente : le visiteur décrit un film, l'IA du serveur propose les plus proches.

import { Router } from 'express';
import { chercherFilms } from '../recherche.js';

const routeur = Router();

// GET /api/recherche?q=un prof seul dans l'espace  →  [{ id: 3, score: 0.63 }, …]
routeur.get('/', async (req, res) => {
  const question = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (question.length < 3 || question.length > 200) {
    return res.status(400).json({ message: 'Décrivez le film en 3 à 200 caractères.' });
  }
  try {
    res.json(await chercherFilms(question));
  } catch (erreur) {
    // Modèle pas encore téléchargé, plus de mémoire… : le site garde sa recherche par titre
    console.error('Recherche intelligente indisponible :', erreur.message);
    res.status(503).json({ message: 'La recherche intelligente est indisponible pour le moment.' });
  }
});

export default routeur;
