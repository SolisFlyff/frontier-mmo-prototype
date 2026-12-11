'use strict';
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {promisify}=require('node:util');
const scrypt=promisify(crypto.scrypt);
const token=()=>crypto.randomBytes(32).toString('hex');
const hash=value=>crypto.createHash('sha256').update(value).digest('hex');

async function playerStore(env=process.env){
  const settings=JSON.parse(fs.readFileSync(path.join(__dirname,'db_config.json'),'utf8').replace(/^\uFEFF/,''));
  const integrated=env.SQL_TRUSTED_CONNECTION!==undefined
    ?env.SQL_TRUSTED_CONNECTION==='1':settings.trustedConnection!==false;
  const host=env.SQL_HOST||(integrated?settings.host:(settings.host==='lpc:localhost'?null:settings.host));
  const sql=integrated?require('mssql/msnodesqlv8'):require('mssql');
  const database=env.SQL_DATABASE||settings.database||'FrontierMMO';
  if(!/^[a-zA-Z0-9_]{1,128}$/.test(database))throw Error('Invalid database name');
  async function connect(db){
    const config={server:host||'127.0.0.1',database:db,user:env.SQL_USER||settings.user,password:env.SQL_PASSWORD,
      options:{encrypt:true,trustServerCertificate:env.SQL_TRUST_CERTIFICATE===undefined?settings.trustServerCertificate===true:env.SQL_TRUST_CERTIFICATE==='1'},
      connectionTimeout:5000,requestTimeout:10000};
    const instanceName=env.SQL_INSTANCE||settings.instance;
    const port=env.SQL_PORT||settings.port;
    if(instanceName)config.options.instanceName=instanceName;
    else if(port)config.port=Number(port);
    if(integrated){
      const instance=host||'lpc:localhost';
      if(!/^[a-zA-Z0-9_.:\\,-]+$/.test(instance))throw Error('Invalid trusted SQL instance');
      config.connectionString='Driver={ODBC Driver 17 for SQL Server};Server='+instance+';Database='+db+';Trusted_Connection=Yes;';
    }else if(!config.user||!config.password)throw Error('Set SQL_USER and SQL_PASSWORD.');
    const pool=new sql.ConnectionPool(config);
    pool.on('error',()=>{});
    try{return await pool.connect();}catch(error){await pool.close();throw error;}
  }
  let pool;
  try{pool=await connect(database);}catch{
    const master=await connect('master');
    try{await master.request().batch("IF DB_ID(N'"+database+"') IS NULL EXEC(N'CREATE DATABASE ["+database+"]');");}
    finally{await master.close();}
    pool=await connect(database);
  }
  try{await pool.request().batch(fs.readFileSync(path.join(__dirname,'setup_mssql.sql'),'utf8').split(/^GO\s*$/m).at(-1));}
  catch(error){await pool.close();throw error;}

  const accountRequest=(id)=>pool.request().input('account',sql.Char(64),id);
  async function save(id,player,create=false){
    const {recordset}=await accountRequest(id).input('id',sql.NVarChar(80),player.id)
      .input('snapshot',sql.NVarChar(sql.MAX),JSON.stringify(player)).input('create',sql.Bit,create).query(`
      SET XACT_ABORT ON;
      SET NOCOUNT ON;
      BEGIN TRANSACTION;
      IF NOT EXISTS(SELECT 1 FROM dbo.Accounts WITH (UPDLOCK,HOLDLOCK) WHERE AccountId=@account)
        INSERT dbo.Accounts(AccountId) VALUES(@account);
      DECLARE @old bigint = (SELECT UpdatedAt FROM dbo.Characters WITH (UPDLOCK,HOLDLOCK) WHERE AccountId=@account AND CharacterId=@id);
      DECLARE @at bigint = JSON_VALUE(@snapshot,'$.updatedAt');
      IF @old IS NOT NULL AND (@create=1 OR @old>=@at)
      BEGIN COMMIT; SELECT CAST(0 AS bit) AS Saved; RETURN; END;
      IF @old IS NULL INSERT dbo.Characters(AccountId,CharacterId,Nickname,Race,Job,PlayerLevel,Experience,Gold,UpdatedAt,Snapshot)
        VALUES(@account,@id,JSON_VALUE(@snapshot,'$.name'),JSON_VALUE(@snapshot,'$.race'),JSON_VALUE(@snapshot,'$.job'),
          JSON_VALUE(@snapshot,'$.level'),JSON_VALUE(@snapshot,'$.xp'),JSON_VALUE(@snapshot,'$.gold'),@at,@snapshot);
      UPDATE dbo.Characters SET Nickname=JSON_VALUE(@snapshot,'$.name'),Race=JSON_VALUE(@snapshot,'$.race'),
        Job=JSON_VALUE(@snapshot,'$.job'),PlayerLevel=JSON_VALUE(@snapshot,'$.level'),Experience=JSON_VALUE(@snapshot,'$.xp'),
        Gold=JSON_VALUE(@snapshot,'$.gold'),Diamonds=JSON_VALUE(@snapshot,'$.growth.diamonds'),
        StatPoints=JSON_VALUE(@snapshot,'$.growth.left'),Str=JSON_VALUE(@snapshot,'$.growth.stats.str'),
        Dex=JSON_VALUE(@snapshot,'$.growth.stats.dex'),Vit=JSON_VALUE(@snapshot,'$.growth.stats.vit'),
        Intellect=JSON_VALUE(@snapshot,'$.growth.stats.int'),PositionX=JSON_VALUE(@snapshot,'$.position.x'),
        PositionY=JSON_VALUE(@snapshot,'$.position.y'),PositionZ=JSON_VALUE(@snapshot,'$.position.z'),
        UpdatedAt=@at,Snapshot=@snapshot WHERE AccountId=@account AND CharacterId=@id;
      DELETE dbo.Inventory WHERE AccountId=@account AND CharacterId=@id;
      INSERT dbo.Inventory(AccountId,CharacterId,ItemId,Quantity,Equipped)
        SELECT @account,@id,ItemId,MAX(Quantity),MAX(CASE WHEN Equipped=1 THEN 1 ELSE 0 END)
        FROM OPENJSON(@snapshot,'$.items') WITH (ItemId bigint '$.id',Quantity bigint '$.count',Equipped bit '$.equipped') GROUP BY ItemId;
      DELETE dbo.Quests WHERE AccountId=@account AND CharacterId=@id;
      INSERT dbo.Quests(AccountId,CharacterId,Chapter,Phase,Progress,Completed) VALUES
        (@account,@id,JSON_VALUE(@snapshot,'$.quest.chapter'),JSON_VALUE(@snapshot,'$.quest.phase'),
         JSON_VALUE(@snapshot,'$.quest.progress'),JSON_QUERY(@snapshot,'$.quest.claimed'));
      DELETE dbo.Guilds WHERE AccountId=@account AND CharacterId=@id;
      IF JSON_VALUE(@snapshot,'$.growth.guild.name') IS NOT NULL INSERT dbo.Guilds(AccountId,CharacterId,GuildName,GuildState)
        VALUES(@account,@id,JSON_VALUE(@snapshot,'$.growth.guild.name'),JSON_QUERY(@snapshot,'$.growth.guild'));
      COMMIT;
      SELECT CAST(1 AS bit) AS Saved;
    `);
    return Boolean(recordset[0].Saved);
  }

  async function list(id,guest=false){
    const {recordset}=await accountRequest(id).query('SELECT TOP (32) Snapshot FROM dbo.Characters WHERE AccountId=@account ORDER BY UpdatedAt DESC');
    if(recordset.length||!guest||database==='Frontier')return recordset.map(row=>JSON.parse(row.Snapshot));
    // The former deployment stored one guest snapshot in the separate Frontier database.
    let legacy;
    try{
      const result=await accountRequest(id).query("IF OBJECT_ID(N'Frontier.dbo.FrontierGuestCharacters',N'U') IS NOT NULL EXEC sp_executesql N'SELECT Snapshot FROM Frontier.dbo.FrontierGuestCharacters WHERE GuestDigest=@id',N'@id char(64)',@id=@account;");
      legacy=result.recordset?.[0];
    }catch(error){console.warn('Legacy guest lookup unavailable:',error.code);}
    if(!legacy)return [];
    const player=JSON.parse(legacy.Snapshot);
    await save(id,player);
    return [player];
  }

  async function authenticate(name,password,register){
    const request=()=>pool.request().input('name',sql.VarChar(32),name);
    let account;
    if(register){
      const id=token(),salt=token(),key=(await scrypt(password,salt,64)).toString('hex');
      try{await request().input('id',sql.Char(64),id).input('salt',sql.VarChar(64),salt).input('key',sql.VarChar(128),key)
        .query('INSERT dbo.Accounts(AccountId,LoginName,PasswordSalt,PasswordHash) VALUES(@id,@name,@salt,@key)');}
      catch(error){if([2601,2627].includes(error.number))return null;throw error;}
      account={AccountId:id};
    }else{
      const {recordset}=await request().query('SELECT AccountId,PasswordSalt,PasswordHash FROM dbo.Accounts WHERE LoginName=@name');
      account=recordset[0];
      const candidate=await scrypt(password,account?.PasswordSalt||'frontier-missing-account',64);
      if(!account||!crypto.timingSafeEqual(candidate,Buffer.from(account.PasswordHash,'hex')))return null;
    }
    const session=token();
    await accountRequest(account.AccountId).input('digest',sql.Char(64),hash(session)).query(
      'DELETE dbo.AccountSessions WHERE AccountId=@account AND ExpiresAt<SYSUTCDATETIME(); INSERT dbo.AccountSessions VALUES(@digest,@account,DATEADD(day,30,SYSUTCDATETIME()));');
    return session;
  }

  return {save,list,authenticate,close:()=>pool.close(),onDisconnect:listener=>pool.on('error',listener),
    async session(digest){
      const {recordset}=await pool.request().input('digest',sql.Char(64),digest)
        .query('SELECT AccountId FROM dbo.AccountSessions WHERE TokenDigest=@digest AND ExpiresAt>SYSUTCDATETIME()');
      return recordset[0]?.AccountId;
    },
    async logout(digest){await pool.request().input('digest',sql.Char(64),digest).query('DELETE dbo.AccountSessions WHERE TokenDigest=@digest');},
  };
}
module.exports={playerStore};
