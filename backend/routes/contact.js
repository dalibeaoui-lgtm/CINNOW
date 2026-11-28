// Messages envoyés depuis la page Contact.

import { Router } from 'express';
import { requete } from '../db.js';

const routeur = Router();

const SUJETS = ['reservation', 'paiement', 'boutique', 'evenement', 'autre'];

// POST /api/messages  { nom, email, sujet, message }
// Le message est enregistré dans la table « messages » de la base
routeur.post('/', async (req, res) => {
  const { nom, email, sujet, message } = req.body ?? {};

  // Le serveur vérifie tout, même si la page a déjà vérifié
  if (typeof nom !== 'string' || nom.trim().length < 2 || nom.length > 80) {
    return res.status(400).json({ message: 'Le nom doit faire entre 2 et 80 caractères.' });
  }
  if (typeof email !== 'string' || !/^\S+@\S+\.\S+$/.test(email.trim())) {
    return res.status(400).json({ message: 'Adresse e-mail invalide.' });
  }
  if (!SUJETS.includes(sujet)) {
    return res.status(400).json({ message: 'Sujet inconnu.' });
  }
  if (typeof message !== 'string' || message.trim().length < 10 || message.length > 1000) {
    return res.status(400).json({ message: 'Le message doit faire entre 10 et 1000 caractères.' });
  }

  const [enregistre] = await requete(
    'insert into messages (nom, email, sujet, message) values ($1, $2, $3, $4) returning id',
    [nom.trim(), email.trim().toLowerCase(), sujet, message.trim()],
  );
  res.status(201).json({ id: enregistre.id });
});

export default routeur;
