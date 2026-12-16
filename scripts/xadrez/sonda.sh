set -x
mkdir -p sonda; cd sonda
H='User-Agent: simulador-multiesportes (github.com/agamemnon140/simulador-multiesportes)'
curl -sS -H "$H" -m 60 'https://lichess.org/api/broadcast/top?page=1' -o top1.json; head -c 300 top1.json; echo
curl -sS -H "$H" -m 60 'https://lichess.org/api/broadcast/top?page=40' -o top40.json; head -c 300 top40.json; echo
curl -sS -H "$H" -m 60 'https://lichess.org/api/broadcast/top?page=200' -o top200.json; head -c 300 top200.json; echo
TOUR=$(python3 -c "import json;d=json.load(open('top1.json'));print((d.get('active') or [d['past']['currentPageResults'][0]])[0]['tour']['id'])")
curl -sS -H "$H" -m 60 "https://lichess.org/api/broadcast/$TOUR" -o tour.json
curl -sS -H "$H" -m 120 "https://lichess.org/api/broadcast/$TOUR.pgn" -o tour.pgn; head -c 3000 tour.pgn > tour_inicio.pgn; rm tour.pgn
curl -sS -H "$H" -m 60 "https://lichess.org/api/broadcast/$TOUR/players" -o players.json
curl -sS -m 60 -I https://database.lichess.org/broadcast/ > db_broadcast_head.txt
curl -sS -m 60 https://database.lichess.org/broadcast/ | head -c 4000 > db_broadcast_index.html
for f in standard_rating_list.zip rapid_rating_list.zip blitz_rating_list.zip standard_dec25frl.zip standard_jan24frl.zip blitz_dec25frl.zip; do
  curl -sS -m 120 -L "https://ratings.fide.com/download/$f" -o $f; ls -la $f
  unzip -l $f >> fide_zips.txt 2>&1
  unzip -p $f 2>/dev/null | head -5 > ${f%.zip}_inicio.txt
  rm -f $f
done
ls -la
