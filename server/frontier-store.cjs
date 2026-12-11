'use strict';

async function playerStore(env=process.env){
  const integrated=env.SQL_TRUSTED_CONNECTION==='1';
  const sql=integrated?require('mssql/msnodesqlv8'):require('mssql');
  const connection={
    server:env.SQL_HOST||'127.0.0.1',
    database:env.SQL_DATABASE||'Frontier',
    user:env.SQL_USER,password:env.SQL_PASSWORD,
    options:{encrypt:true,trustServerCertificate:env.SQL_TRUST_CERTIFICATE==='1'},
    connectionTimeout:5000,requestTimeout:5000,
  };
  if(env.SQL_INSTANCE)connection.options.instanceName=env.SQL_INSTANCE;
  else if(env.SQL_PORT)connection.port=Number(env.SQL_PORT);
  if(!integrated&&(!connection.user||!connection.password))throw Error('Set SQL_USER and SQL_PASSWORD in frontier-server.env.');
  if(integrated){
    const instance=env.SQL_HOST||'lpc:localhost';
    const database=connection.database;
    if(!/^[a-zA-Z0-9_.:\\,-]+$/.test(instance)||!/^[a-zA-Z0-9_]+$/.test(database))throw Error('Invalid trusted SQL instance or database.');
    connection.connectionString='Driver={ODBC Driver 17 for SQL Server};Server='+instance+';Database='+database+';Trusted_Connection=Yes;';
  }
  const pool=await new sql.ConnectionPool(connection).connect();
  pool.on('error',error=>console.error('SQL pool:',error.code||error.message));
  try{
    await pool.request().batch(`
      IF OBJECT_ID(N'dbo.FrontierGuestCharacters',N'U') IS NULL
      BEGIN
        CREATE TABLE dbo.FrontierGuestCharacters(
          GuestDigest char(64) NOT NULL PRIMARY KEY,
          Nickname nvarchar(32) NOT NULL,
          Race tinyint NOT NULL, Job tinyint NOT NULL, PlayerLevel int NOT NULL,
          UpdatedAt bigint NOT NULL, Snapshot nvarchar(max) NOT NULL
          CHECK (ISJSON(Snapshot)=1)
        );
      END;
    `);
  }catch(error){await pool.close();throw error;}
  return {
    async load(digest){
      const {recordset}=await pool.request().input('digest',sql.Char(64),digest)
        .query('SELECT Snapshot FROM dbo.FrontierGuestCharacters WHERE GuestDigest=@digest');
      return recordset[0] ? JSON.parse(recordset[0].Snapshot) : null;
    },
    async save(digest,player){
      const {rowsAffected}=await pool.request()
        .input('digest',sql.Char(64),digest).input('name',sql.NVarChar(32),player.name)
        .input('race',sql.TinyInt,player.race).input('job',sql.TinyInt,player.job)
        .input('level',sql.Int,player.level).input('at',sql.BigInt,player.updatedAt)
        .input('snapshot',sql.NVarChar(sql.MAX),JSON.stringify(player)).query(`
          MERGE dbo.FrontierGuestCharacters WITH (HOLDLOCK) AS dest
          USING (SELECT @digest AS GuestDigest) AS src ON dest.GuestDigest=src.GuestDigest
          WHEN MATCHED AND dest.UpdatedAt<@at THEN UPDATE SET
            Nickname=@name,Race=@race,Job=@job,PlayerLevel=@level,UpdatedAt=@at,Snapshot=@snapshot
          WHEN NOT MATCHED THEN INSERT (GuestDigest,Nickname,Race,Job,PlayerLevel,UpdatedAt,Snapshot)
            VALUES (@digest,@name,@race,@job,@level,@at,@snapshot);
        `);
      return rowsAffected[0]>0;
    },
  };
}
module.exports={playerStore};
