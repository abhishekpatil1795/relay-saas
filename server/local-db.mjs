import { PGlite } from '@electric-sql/pglite';

export function openLocalDatabase(directory) {
  const pg=new PGlite(directory);
  let queue=Promise.resolve();
  return {
    query:(...args)=>queue.then(()=>pg.query(...args)),
    end:()=>pg.close(),
    async connect(){
      const previous=queue;
      let release;
      queue=new Promise(resolve=>{release=resolve});
      await previous;
      return {
        async query(sql,values){
          const result=values?await pg.query(sql,values):(await pg.exec(sql))[0];
          return {...result,rowCount:result?.affectedRows||result?.rows?.length||0};
        },
        release
      };
    }
  };
}
