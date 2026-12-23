"""Codes d'État de GCAT en français."""

PAYS = dict(p.split("=") for p in """US=États-Unis;SU=URSS;CN=Chine;RU=Russie;F=France;J=Japon;UK=Royaume-Uni;IN=Inde
NZ=Nouvelle-Zélande;I-ESA=Agence spatiale européenne;D=Allemagne;I=Italie;CA=Canada;KR=Corée du Sud;L=Luxembourg
E=Espagne;AU=Australie;IL=Israël;I-INT=Intelsat;TR=Turquie;UY=Uruguay;FI=Finlande;TW=Taïwan;BR=Brésil
I-EU=Union européenne;IR=Iran;UAE=Émirats arabes unis;SG=Singapour;PL=Pologne;ID=Indonésie;CH=Suisse;GR=Grèce
NL=Pays-Bas;N=Norvège;I-EUM=Eumetsat;S=Suède;MX=Mexique;SA=Arabie saoudite;AR=Argentine;DK=Danemark;I-EUT=Eutelsat
T=Thaïlande;P=Portugal;MY=Malaisie;HK=Hong Kong;HKUK=Hong Kong;I-ESRO=ESRO (Europe);I-ARAB=Arabsat
CZ=République tchèque;EG=Égypte;B=Belgique;PK=Pakistan;MN=Mongolie;HU=Hongrie;LT=Lituanie;ZA=Afrique du Sud
BG=Bulgarie;I-INM=Inmarsat;UA=Ukraine;PH=Philippines;KZ=Kazakhstan;I-NATO=OTAN;CL=Chili;DZ=Algérie;KP=Corée du Nord
VN=Viêt Nam;AT=Autriche;RW=Rwanda;NG=Nigeria;BY=Biélorussie;MA=Maroc;PE=Pérou;SK=Slovaquie;RO=Roumanie;EC=Équateur
SI=Slovénie;CYM=Îles Caïmans;CO=Colombie;BM=Bermudes;VE=Venezuela;AZ=Azerbaïdjan;EE=Estonie;QA=Qatar;MC=Monaco
NP=Népal;KW=Koweït;CSSR=Tchécoslovaquie;CSFR=Tchécoslovaquie;I-RASC=Rascom (Afrique);MU=Maurice;PR=Porto Rico
IE=Irlande;BD=Bangladesh;AO=Angola;KE=Kenya;BT=Bhoutan;ET=Éthiopie;PY=Paraguay;TN=Tunisie;AM=Arménie;ZW=Zimbabwe
DJ=Djibouti;BO=Bolivie;PG=Papouasie-Nouvelle-Guinée;LA=Laos;LV=Lettonie;GH=Ghana;CR=Costa Rica;JO=Jordanie
LK=Sri Lanka;SD=Soudan;GT=Guatemala;MYM=Birmanie;MD=Moldavie;UG=Ouganda;SN=Sénégal;OM=Oman;HR=Croatie;BW=Botswana
BH=Bahreïn;SB=Îles Salomon;ME=Monténégro;ESIB=Îles Baléares""".replace("\n", ";").split(";"))
