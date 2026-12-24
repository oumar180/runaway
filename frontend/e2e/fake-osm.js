// Answers like Nominatim for two known towns, and finds nothing else.
import { createServer } from 'node:http';

const TOWNS = {
  honfleur: { display_name: 'Honfleur, Calvados, Normandie, France', lat: '49.4188', lon: '0.2333', type: 'town' },
  étretat: { display_name: 'Étretat, Seine-Maritime, Normandie, France', lat: '49.7070', lon: '0.2060', type: 'town' },
};

createServer((request, response) => {
  const query = new URL(request.url, 'http://localhost').searchParams.get('q')?.toLowerCase() || '';
  const found = Object.keys(TOWNS).filter(town => query.includes(town));
  response.setHeader('content-type', 'application/json');
  response.end(JSON.stringify(found.map(town => TOWNS[town])));
}).listen(Number(process.env.PORT), '127.0.0.1');
