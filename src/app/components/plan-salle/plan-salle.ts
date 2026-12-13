import { Component, inject, input, output } from '@angular/core';
import { Traduction } from '../../i18n/traduire.pipe';
import { Catalogue } from '../../services/catalogue';

// Plan de la salle : l'écran, les rangées de sièges et la légende (fond sombre).
// Utilisé par la page Réservation (en ligne) et par le guichet (vente au comptoir) : un seul
// composant, donc exactement le même plan aux deux endroits.
// Utilisation : <app-plan-salle [occupees]="occupees()" [choisies]="places()"
//                 [verification]="verification()" (basculer)="basculerPlace($event)" />
@Component({
  selector: 'app-plan-salle',
  imports: [Traduction],
  templateUrl: './plan-salle.html',
  styleUrl: './plan-salle.scss',
})
export class PlanSalle {
  readonly occupees = input.required<Set<string>>(); // places déjà vendues (en gris)
  readonly choisies = input.required<string[]>(); //   places choisies (en or)
  readonly verification = input(false); //             le serveur confirme les places libres
  readonly basculer = output<string>(); //             clic sur un siège libre : « F7 »

  // Plan de la salle (envoyé par le serveur)
  private readonly salle = inject(Catalogue).salle();
  protected readonly rangees = this.salle.rangees;
  protected readonly numeros = Array.from({ length: this.salle.placesParRangee }, (_, i) => i + 1);
  protected readonly allees = this.salle.alleesApres;
  protected readonly maxPlaces = this.salle.maxPlaces;
}
