// The server as Circus starts it: the first line of the output is the address, and the end of the input is the end of Circus.
import {serve} from '../serve.mjs';

// The page keeps its state by its address, so the port is the same each time if it is free.
const PORT = 41796;

const port = await serve(PORT).catch(error => {
  if (error.code !== 'EADDRINUSE') throw error;
  return serve(0);
});
console.log(`http://localhost:${port}`);
process.stdin.resume().once('end', () => process.exit());
