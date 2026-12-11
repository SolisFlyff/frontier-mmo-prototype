-- Run this file using sqlcmd or SSMS for manual provisioning.
USE master;
IF DB_ID(N'FrontierMMO') IS NULL EXEC(N'CREATE DATABASE [FrontierMMO]');
GO
USE [FrontierMMO];
GO
-- Frontier schema
SET XACT_ABORT ON;
BEGIN TRANSACTION;
DECLARE @lock int;
EXEC @lock=sp_getapplock @Resource=N'FrontierMMO:setup',@LockMode=N'Exclusive',@LockOwner=N'Transaction',@LockTimeout=10000;
IF @lock<0 THROW 51000,'Frontier schema lock unavailable',1;

IF OBJECT_ID(N'dbo.Accounts',N'U') IS NULL CREATE TABLE dbo.Accounts(
  AccountId char(64) NOT NULL PRIMARY KEY,
  LoginName varchar(32) NULL,
  PasswordSalt varchar(64) NULL,
  PasswordHash varchar(128) NULL,
  CreatedAt datetime2 NOT NULL DEFAULT SYSUTCDATETIME()
);
IF NOT EXISTS(SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID(N'dbo.Accounts') AND name=N'UX_Accounts_Login')
  CREATE UNIQUE INDEX UX_Accounts_Login ON dbo.Accounts(LoginName) WHERE LoginName IS NOT NULL;

IF OBJECT_ID(N'dbo.AccountSessions',N'U') IS NULL CREATE TABLE dbo.AccountSessions(
  TokenDigest char(64) NOT NULL PRIMARY KEY,
  AccountId char(64) NOT NULL REFERENCES dbo.Accounts(AccountId),
  ExpiresAt datetime2 NOT NULL
);

IF OBJECT_ID(N'dbo.Characters',N'U') IS NULL CREATE TABLE dbo.Characters(
  AccountId char(64) NOT NULL REFERENCES dbo.Accounts(AccountId),
  CharacterId nvarchar(80) NOT NULL,
  Nickname nvarchar(32) NOT NULL, Race tinyint NOT NULL, Job tinyint NOT NULL, PlayerLevel int NOT NULL,
  Experience bigint NOT NULL, Gold bigint NOT NULL, Diamonds int NULL,
  StatPoints int NULL, Str int NULL, Dex int NULL, Vit int NULL, Intellect int NULL,
  PositionX float NULL, PositionY float NULL, PositionZ float NULL,
  UpdatedAt bigint NOT NULL, Snapshot nvarchar(max) NOT NULL CHECK (ISJSON(Snapshot)=1),
  PRIMARY KEY(AccountId,CharacterId)
);
IF OBJECT_ID(N'dbo.Inventory',N'U') IS NULL CREATE TABLE dbo.Inventory(
  AccountId char(64) NOT NULL, CharacterId nvarchar(80) NOT NULL, ItemId bigint NOT NULL,
  Quantity bigint NOT NULL, Equipped bit NOT NULL,
  PRIMARY KEY(AccountId,CharacterId,ItemId),
  FOREIGN KEY(AccountId,CharacterId) REFERENCES dbo.Characters(AccountId,CharacterId)
);
IF OBJECT_ID(N'dbo.Quests',N'U') IS NULL CREATE TABLE dbo.Quests(
  AccountId char(64) NOT NULL, CharacterId nvarchar(80) NOT NULL,
  Chapter tinyint NULL, Phase varchar(16) NULL, Progress int NULL, Completed nvarchar(max) NULL,
  PRIMARY KEY(AccountId,CharacterId),
  FOREIGN KEY(AccountId,CharacterId) REFERENCES dbo.Characters(AccountId,CharacterId)
);
IF OBJECT_ID(N'dbo.Guilds',N'U') IS NULL CREATE TABLE dbo.Guilds(
  AccountId char(64) NOT NULL, CharacterId nvarchar(80) NOT NULL,
  GuildName nvarchar(32) NOT NULL, GuildState nvarchar(max) NOT NULL CHECK (ISJSON(GuildState)=1),
  PRIMARY KEY(AccountId,CharacterId),
  FOREIGN KEY(AccountId,CharacterId) REFERENCES dbo.Characters(AccountId,CharacterId)
);
COMMIT;
