import { Component, effect, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { BarreNavigation } from './components/barre-navigation/barre-navigation';
import { Header } from './components/header/header';
import { Footer } from './components/footer/footer';
import { TiroirPanier } from './components/tiroir-panier/tiroir-panier';
import { CLE_STOCKAGE_LANGUE, langueActive } from './i18n/langue';
import { Traduction } from './i18n/traduire.pipe';
import { Catalogue } from './services/catalogue';
import { ecrireStockage } from './utils/stockage';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, BarreNavigation, Header, Footer, TiroirPanier, Traduction],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  // Pour afficher un bandeau si le serveur ne répond pas
  protected readonly catalogue = inject(Catalogue);

  // Vrai sur les pages du guichet (/guichet…), réservées au personnel
  protected readonly guichet = toSignal(
    inject(Router).events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects.startsWith('/guichet')),
    ),
    { initialValue: location.pathname.startsWith('/guichet') },
  );

  constructor() {
    // À chaque changement de langue : <html lang="…"> (lecteurs d'écran, césure) et sauvegarde
    effect(() => {
      document.documentElement.lang = langueActive();
      ecrireStockage(CLE_STOCKAGE_LANGUE, langueActive());
    });
  }
}
