/* Anagrafica di partenza del personale e dei mezzi.
 * VERSIONE DEMO: nomi, imprese e targhe sono INVENTATI, solo per mostrare l'app.
 * Per l'uso reale sostituire gli elenchi con quelli del cantiere (id univoci, attivo: 'SI' o 'NO').
 * Dal telefono si possono aggiungere voci e disattivarle (pannello Dati e anagrafica). */
window.ANAGRAFICA = {
 "personale": [
  {
   "id": "P01",
   "nome": "Ing. Paolo Ferretti",
   "qualifica": "Direttore tecnico",
   "impresa": "Impresa Alfa S.p.A.",
   "attivo": "SI"
  },
  {
   "id": "P02",
   "nome": "Geom. Luca Marchetti",
   "qualifica": "Capo cantiere",
   "impresa": "Impresa Alfa S.p.A.",
   "attivo": "SI"
  },
  {
   "id": "P03",
   "nome": "Andrea Rinaldi",
   "qualifica": "Preposto / caposquadra",
   "impresa": "Impresa Alfa S.p.A.",
   "attivo": "SI"
  },
  {
   "id": "P04",
   "nome": "Stefano Galli",
   "qualifica": "Preposto / caposquadra",
   "impresa": "Impresa Alfa S.p.A.",
   "attivo": "SI"
  },
  {
   "id": "P05",
   "nome": "Davide Conti",
   "qualifica": "Operaio specializzato",
   "impresa": "Impresa Alfa S.p.A.",
   "attivo": "SI"
  },
  {
   "id": "P06",
   "nome": "Matteo Fontana",
   "qualifica": "Operaio specializzato",
   "impresa": "Impresa Alfa S.p.A.",
   "attivo": "SI"
  },
  {
   "id": "P07",
   "nome": "Simone Moretti",
   "qualifica": "Operatore macchine",
   "impresa": "Impresa Alfa S.p.A.",
   "attivo": "SI"
  },
  {
   "id": "P08",
   "nome": "Fabio Lombardi",
   "qualifica": "Operatore macchine",
   "impresa": "Impresa Alfa S.p.A.",
   "attivo": "SI"
  },
  {
   "id": "P09",
   "nome": "Pietro Bassi",
   "qualifica": "Operatore macchine",
   "impresa": "Impresa Alfa S.p.A.",
   "attivo": "SI"
  },
  {
   "id": "P10",
   "nome": "Giorgio Barbieri",
   "qualifica": "Operaio qualificato",
   "impresa": "Impresa Alfa S.p.A.",
   "attivo": "SI"
  },
  {
   "id": "P11",
   "nome": "Nicola De Santis",
   "qualifica": "Operaio qualificato",
   "impresa": "Impresa Alfa S.p.A.",
   "attivo": "SI"
  },
  {
   "id": "P12",
   "nome": "Alessandro Ferri",
   "qualifica": "Operaio comune",
   "impresa": "Impresa Alfa S.p.A.",
   "attivo": "SI"
  },
  {
   "id": "P13",
   "nome": "Sergio Mancini",
   "qualifica": "Operaio comune",
   "impresa": "Impresa Alfa S.p.A.",
   "attivo": "SI"
  },
  {
   "id": "P14",
   "nome": "Riccardo Pellegrini",
   "qualifica": "Autista",
   "impresa": "Impresa Alfa S.p.A.",
   "attivo": "SI"
  },
  {
   "id": "P15",
   "nome": "Geom. Elena Martini",
   "qualifica": "Tecnico / geometra",
   "impresa": "Impresa Alfa S.p.A.",
   "attivo": "SI"
  },
  {
   "id": "P16",
   "nome": "Franco Testa",
   "qualifica": "Addetto sicurezza / presidio",
   "impresa": "Impresa Alfa S.p.A.",
   "attivo": "SI"
  },
  {
   "id": "P17",
   "nome": "Roberto Caruso",
   "qualifica": "Preposto / caposquadra",
   "impresa": "Beta Costruzioni S.r.l.",
   "attivo": "SI"
  },
  {
   "id": "P18",
   "nome": "Antonio Sala",
   "qualifica": "Operaio specializzato",
   "impresa": "Beta Costruzioni S.r.l.",
   "attivo": "SI"
  },
  {
   "id": "P19",
   "nome": "Michele Leone",
   "qualifica": "Operaio qualificato",
   "impresa": "Beta Costruzioni S.r.l.",
   "attivo": "SI"
  },
  {
   "id": "P20",
   "nome": "Giuseppe Longo",
   "qualifica": "Operaio comune",
   "impresa": "Beta Costruzioni S.r.l.",
   "attivo": "SI"
  },
  {
   "id": "P21",
   "nome": "Enrico Gentile",
   "qualifica": "Preposto / caposquadra",
   "impresa": "Gamma Scavi S.r.l.",
   "attivo": "SI"
  },
  {
   "id": "P22",
   "nome": "Massimo Valentini",
   "qualifica": "Operatore macchine",
   "impresa": "Gamma Scavi S.r.l.",
   "attivo": "SI"
  },
  {
   "id": "P23",
   "nome": "Claudio Bianco",
   "qualifica": "Operaio specializzato",
   "impresa": "Gamma Scavi S.r.l.",
   "attivo": "SI"
  },
  {
   "id": "P24",
   "nome": "Daniele Rossetti",
   "qualifica": "Operaio comune",
   "impresa": "Gamma Scavi S.r.l.",
   "attivo": "SI"
  },
  {
   "id": "P25",
   "nome": "Walter Serra",
   "qualifica": "Preposto / caposquadra",
   "impresa": "Delta Asfalti S.r.l.",
   "attivo": "SI"
  },
  {
   "id": "P26",
   "nome": "Luigi Farina",
   "qualifica": "Operatore macchine",
   "impresa": "Delta Asfalti S.r.l.",
   "attivo": "SI"
  }
 ],
 "mezzi": [
  {
   "id": "M01",
   "descr": "Escavatore cingolato 21 t",
   "cat": "Escavatore",
   "targa": "M-A01",
   "impresa": "Impresa Alfa S.p.A.",
   "attivo": "SI"
  },
  {
   "id": "M02",
   "descr": "Escavatore cingolato 14 t",
   "cat": "Escavatore",
   "targa": "M-A02",
   "impresa": "Impresa Alfa S.p.A.",
   "attivo": "SI"
  },
  {
   "id": "M03",
   "descr": "Miniescavatore 5 t",
   "cat": "Miniescavatore",
   "targa": "M-A03",
   "impresa": "Impresa Alfa S.p.A.",
   "attivo": "SI"
  },
  {
   "id": "M04",
   "descr": "Pala gommata",
   "cat": "Pala gommata",
   "targa": "M-A04",
   "impresa": "Impresa Alfa S.p.A.",
   "attivo": "SI"
  },
  {
   "id": "M05",
   "descr": "Autocarro 4 assi",
   "cat": "Autocarro",
   "targa": "ZZ 101 AA",
   "impresa": "Impresa Alfa S.p.A.",
   "attivo": "SI"
  },
  {
   "id": "M06",
   "descr": "Autocarro con gru",
   "cat": "Autocarro con gru",
   "targa": "ZZ 102 AA",
   "impresa": "Impresa Alfa S.p.A.",
   "attivo": "SI"
  },
  {
   "id": "M07",
   "descr": "Rullo compattatore 3 t",
   "cat": "Rullo compattatore",
   "targa": "M-A05",
   "impresa": "Impresa Alfa S.p.A.",
   "attivo": "SI"
  },
  {
   "id": "M08",
   "descr": "Impianto well-point",
   "cat": "Impianto well-point",
   "targa": "M-A06",
   "impresa": "Impresa Alfa S.p.A.",
   "attivo": "SI"
  },
  {
   "id": "M09",
   "descr": "Furgone del presidio",
   "cat": "Furgone",
   "targa": "ZZ 103 AA",
   "impresa": "Impresa Alfa S.p.A.",
   "attivo": "SI"
  },
  {
   "id": "M10",
   "descr": "Autogru 50 t",
   "cat": "Autogru",
   "targa": "ZZ 201 BB",
   "impresa": "Beta Costruzioni S.r.l.",
   "attivo": "SI"
  },
  {
   "id": "M11",
   "descr": "Pompa per calcestruzzo",
   "cat": "Pompa",
   "targa": "ZZ 202 BB",
   "impresa": "Beta Costruzioni S.r.l.",
   "attivo": "SI"
  },
  {
   "id": "M12",
   "descr": "Trencher",
   "cat": "Trencher",
   "targa": "M-G01",
   "impresa": "Gamma Scavi S.r.l.",
   "attivo": "SI"
  },
  {
   "id": "M13",
   "descr": "Microtunnel DN1400 (fresa e spinta)",
   "cat": "Altro",
   "targa": "M-G02",
   "impresa": "Gamma Scavi S.r.l.",
   "attivo": "SI"
  },
  {
   "id": "M14",
   "descr": "Fresa stradale",
   "cat": "Fresa / scarificatrice",
   "targa": "M-D01",
   "impresa": "Delta Asfalti S.r.l.",
   "attivo": "SI"
  },
  {
   "id": "M15",
   "descr": "Vibrofinitrice",
   "cat": "Vibrofinitrice",
   "targa": "M-D02",
   "impresa": "Delta Asfalti S.r.l.",
   "attivo": "SI"
  }
 ]
};
