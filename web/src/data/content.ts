// Conteúdo fixo do site (marcas, apoiadores, programas, equipe, galeria).
// Para adicionar um patrocinador: coloque o logo em src/assets/parceiros e inclua uma linha abaixo.
import type { ImageMetadata } from 'astro';

import tradicao from '../assets/parceiros/tradicao.png';
import ibcm from '../assets/parceiros/ibcm.png';
import nescafe from '../assets/parceiros/nescafe-3a.png';
import martins from '../assets/parceiros/martins-pinto.png';
import openway from '../assets/parceiros/open-way.png';
import grey from '../assets/parceiros/grey-pneus.png';
import extin from '../assets/parceiros/extinbrassil.png';
import pansera from '../assets/parceiros/pansera.png';
import beto from '../assets/parceiros/beto-das-chaves.png';
import color from '../assets/parceiros/color-tintas.png';
import midia3 from '../assets/parceiros/midia3.png';
import passo from '../assets/parceiros/passografic.jpeg';
import falk from '../assets/parceiros/falkemback.png';
import penta from '../assets/parceiros/pentagono.png';
import bola from '../assets/parceiros/bolabola.png';
import assim from '../assets/parceiros/assim.png';
import cuias from '../assets/parceiros/cuias.png';

import bm from '../assets/apoio/brigada-militar.png';
import pc from '../assets/apoio/policia-civil.png';
import igp from '../assets/apoio/igp.png';
import bomb from '../assets/apoio/bombeiros.png';
import susepe from '../assets/apoio/susepe.png';
import prf from '../assets/apoio/prf.png';
import ssp from '../assets/apoio/ssp.jpg';
import correio from '../assets/apoio/correio-brigadiano.png';
import asstbm from '../assets/apoio/asstbm.png';

import selmir from '../assets/apresentadores/selmir.jpeg';
import barriquel from '../assets/apresentadores/barriquel.jpeg';
import zambonato from '../assets/apresentadores/zambonato.png';
import lagoa from '../assets/apresentadores/lagoa.png';
import gilmar from '../assets/apresentadores/gilmar.png';
import zibetti from '../assets/apresentadores/zibetti.png';
import damini from '../assets/apresentadores/damini.png';

import g1 from '../assets/img/galeria/01-frente.jpg';
import g2 from '../assets/img/galeria/02-diagonal.jpg';
import g3 from '../assets/img/galeria/03-camera-ptz.jpg';
import g4 from '../assets/img/galeria/04-mesa-de-controle.jpg';
import g5 from '../assets/img/galeria/05-bancada.jpg';
import g6 from '../assets/img/galeria/06-cameras.jpg';
import g7 from '../assets/img/galeria/07-tecnica.jpg';
import g8 from '../assets/img/galeria/08-recepcao.jpg';

export interface Brand {
  name: string;
  logo: ImageMetadata;
  url: string;
  /** cor do cartão quando o logo já vem dentro de um quadro colorido (fica "sangrado", sem caixa preta) */
  bg?: string;
}

export const sponsors: Brand[] = [
  { name: 'Postos Tradição', logo: tradicao, url: 'https://www.instagram.com/tradicaopostos/' },
  { name: 'IBCM', logo: ibcm, url: 'https://www.instagram.com/ibcmrs/' },
  { name: '3A Nescafé', logo: nescafe, url: 'https://www.instagram.com/3aprofissional/' },
  { name: 'Martins Pinto Advocacia', logo: martins, url: 'https://www.instagram.com/martinspintoadvpf' },
  { name: 'Open Way', logo: openway, url: 'https://www.instagram.com/openwaypf/' },
  { name: 'Grey Pneus', logo: grey, url: 'https://share.google/OTVTtFlXKhSgDOMd8' },
  { name: 'ExtinBrassil', logo: extin, url: 'https://www.instagram.com/extinbrassil/' },
  { name: 'Pansera', logo: pansera, url: 'https://www.instagram.com/panserapf/' },
  { name: 'Beto das Chaves', logo: beto, url: 'https://www.instagram.com/betodaschaves/' },
  { name: 'Color Tintas', logo: color, url: 'https://www.instagram.com/colortintasfilial_passofundo/' },
  { name: 'Mídia 3 Comunicação Visual', logo: midia3, bg: '#000000', url: 'https://www.facebook.com/midia3comvisual/' },
  { name: 'Passografic', logo: passo, url: 'https://www.instagram.com/passografic/' },
  { name: 'Falkemback Automóveis', logo: falk, bg: '#002a65', url: 'https://www.instagram.com/falkembackautomoveis/' },
  { name: 'Pentágono Seguros', logo: penta, url: 'https://www.instagram.com/pentagonoseguros/' },
  { name: 'Arena Bola Bola', logo: bola, url: 'https://www.instagram.com/arenabolabola/' },
  { name: 'Assim Limpeza Pesada', logo: assim, url: 'https://www.instagram.com/assimlimpezapesada' },
  { name: 'Cuias Nossa Senhora Aparecida', logo: cuias, url: 'https://www.instagram.com/cuias.nossa.senhora.aparecida/' },
];

export const asstbmBrand: Brand = { name: 'ASSTBM', logo: asstbm, url: 'https://asstbm.org.br/' };

export const support: Brand[] = [
  { name: 'Brigada Militar', logo: bm, url: 'https://www.bm.rs.gov.br/' },
  { name: 'Polícia Civil', logo: pc, url: 'https://www.pc.rs.gov.br/' },
  { name: 'Instituto-Geral de Perícias', logo: igp, url: 'https://igp.rs.gov.br/' },
  { name: 'Corpo de Bombeiros Militar', logo: bomb, url: 'https://www.bombeiros.rs.gov.br/inicial' },
  { name: 'Polícia Penal (SUSEPE)', logo: susepe, url: 'https://policiapenal.rs.gov.br/inicial' },
  { name: 'Polícia Rodoviária Federal', logo: prf, url: 'https://www.gov.br/prf/pt-br' },
  { name: 'Secretaria da Segurança Pública', logo: ssp, url: 'https://www.ssp.rs.gov.br/inicial' },
  { name: 'Correio Brigadiano', logo: correio, url: 'https://correiobrigadiano.com.br/' },
];

export interface Show {
  name: string;
  host: string;
  photos: ImageMetadata[];
  /** 0 = domingo ... 6 = sábado */
  day: number;
  time: string;
  alternate?: boolean;
  url: string;
}

export const shows: Show[] = [
  { name: 'Natural Mente', host: 'Selmir Fagundes', photos: [selmir], day: 1, time: '19h00', url: 'https://www.instagram.com/selmirfagundes' },
  { name: 'Tchê Veteranos / Vida de Bombeiro', host: 'Sgt Luis Ernesto Barriquel', photos: [barriquel], day: 2, time: '19h00', alternate: true, url: 'https://www.instagram.com/luisernestobarriquel' },
  { name: 'Zamba Lagoa Cast', host: 'Evandro Zambonato & Compadre Lagoa', photos: [zambonato, lagoa], day: 3, time: '18h30', url: 'https://www.instagram.com/zambonatoevandro/' },
  { name: 'Voz da Segurança', host: 'Sgt Gilmar Schmidt', photos: [gilmar], day: 3, time: '20h00', url: 'https://www.instagram.com/gilmar_schmidt01/' },
  { name: 'Papo Roxo (AsOfBM PF)', host: 'Álvaro Damini', photos: [damini], day: 4, time: '18h30', url: 'https://www.instagram.com/alvarodamini' },
  { name: 'Voz da Classe (ASSTBM)', host: 'Ten RR José Zibetti', photos: [zibetti], day: 4, time: '20h00', url: 'https://www.instagram.com/josezibetti' },
];

export interface Member {
  name: string;
  initials: string;
  photo?: ImageMetadata;
  instagram: string;
}

// Fotos da equipe: basta salvar em src/assets/equipe com o nome certo (jpg, jpeg, png ou webp):
//   gilmar.jpg · joao-caetano.jpg · joao-buri.jpg
// Sem foto, o cartão mostra as iniciais (e o Gilmar usa a foto de apresentador).
const teamPhotos = import.meta.glob<ImageMetadata>('../assets/equipe/*.{jpg,jpeg,png,webp,JPG,JPEG,PNG,WEBP}', {
  eager: true,
  import: 'default',
});
const teamPhoto = (slug: string): ImageMetadata | undefined =>
  Object.entries(teamPhotos).find(([p]) => p.split('/').pop()!.replace(/\.[^.]+$/, '').toLowerCase() === slug)?.[1];

// A ordem segue `team.members` no dicionário de textos (cargo/descrição traduzidos)
export const team: Member[] = [
  { name: 'Gilmar Schmidt', initials: 'GS', photo: teamPhoto('gilmar') ?? gilmar, instagram: 'https://www.instagram.com/gilmar_schmidt01/' },
  { name: 'João Caetano P. Oliveira', initials: 'JC', photo: teamPhoto('joao-caetano'), instagram: 'https://www.instagram.com/caetano_po/' },
  { name: 'João Emanuel Buri', initials: 'JB', photo: teamPhoto('joao-buri'), instagram: 'https://www.instagram.com/joao.buri/' },
];

// Galeria "O estúdio por dentro" — para trocar/adicionar fotos, coloque em src/assets/img/galeria
export const gallery: ImageMetadata[] = [g1, g2, g3, g4, g5, g6, g7, g8];
