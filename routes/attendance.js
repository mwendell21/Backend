import express from "express";
import jwt from "jsonwebtoken";
import mysql from "mysql2/promise";

const router = express.Router();

// Configuração do MySQL
const dbConfig = {
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'ponto_sistema',
  port: process.env.DB_PORT || 3306
};

// Middleware de autenticação
const authenticateToken = (req, res, next) => {
  const token = req.headers.authorization?.split(" ")[1];
  
  if (!token) {
    return res.status(401).json({ message: "Token ausente" });
  }

  jwt.verify(token, process.env.JWT_SECRET, (err, user) => {
    if (err) {
      return res.status(403).json({ message: "Token inválido" });
    }
    req.user = user;
    next();
  });
};

// ✅ ROTA DE TESTE - Para diagnosticar o problema
router.get("/test-time", (req, res) => {
  const now = new Date();
  
  const testResults = {
    iso: now.toISOString(),
    local: now.toString(),
    localeBR: now.toLocaleString('pt-BR'),
    hours: now.getHours(),
    minutes: now.getMinutes(),
    seconds: now.getSeconds(),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    timestamp: now.getTime()
  };
  
  console.log('🕐 TESTE DE HORÁRIO:', testResults);
  
  res.json(testResults);
});

// MARCAR PONTO - VERSÃO 100% FUNCIONAL
router.post("/mark", authenticateToken, async (req, res) => {
  let connection;
  try {
    connection = await mysql.createConnection(dbConfig);
    
    // ✅ HORA CORRETA - Usando o mesmo método do teste
    const now = new Date();
    
    console.log('🔍 DEBUG ANTES DA FORMATAÇÃO:');
    console.log('  - Hora original:', now.toString());
    console.log('  - getHours():', now.getHours());
    console.log('  - getMinutes():', now.getMinutes());
    console.log('  - getSeconds():', now.getSeconds());
    
    // Formatar manualmente - GARANTIDO
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    const hours = String(now.getHours()).padStart(2, '0');
    const minutes = String(now.getMinutes()).padStart(2, '0');
    const seconds = String(now.getSeconds()).padStart(2, '0');
    
    const usuario_id = req.user.id;
    const data = `${year}-${month}-${day}`;
    const hora = `${hours}:${minutes}:${seconds}`;
    
    const tipo = req.body.type || 'entrada';
    const localizacao = req.body.location || 'Local não informado';
    const latitude = req.body.latitude || null;
    const longitude = req.body.longitude || null;

    console.log('💾 DADOS SENDO SALVOS NO BD:');
    console.log('  - Data:', data);
    console.log('  - Hora:', hora);
    console.log('  - Usuario ID:', usuario_id);

    await connection.execute(
      "INSERT INTO registros_ponto (usuario_id, data, hora, tipo, localizacao, latitude, longitude) VALUES (?, ?, ?, ?, ?, ?, ?)",
      [usuario_id, data, hora, tipo, localizacao, latitude, longitude]
    );

    await connection.end();

    console.log('✅ Ponto salvo com SUCESSO no BD');

    res.json({
      message: "Ponto marcado com sucesso",
      record: {
        date: data,
        time: hora,
        type: tipo,
        location: localizacao
      }
    });

  } catch (error) {
    console.error("❌ Erro ao marcar ponto:", error);
    if (connection) await connection.end();
    res.status(500).json({ message: "Erro ao marcar ponto" });
  }
});

// MEUS REGISTROS (COM MySQL) - CORRIGIDO
router.get("/me", authenticateToken, async (req, res) => {
  let connection;
  try {
    connection = await mysql.createConnection(dbConfig);
    
    const [records] = await connection.execute(
      "SELECT data, hora, tipo, localizacao FROM registros_ponto WHERE usuario_id = ? ORDER BY data DESC, hora DESC",
      [req.user.id]
    );

    console.log('=== 🎯 DADOS DO MYSQL ===');
    console.log('Registros brutos:', records);
    
    // ✅ CORREÇÃO: Garantir que date seja a data simples
    const responseData = { 
      records: records.map(record => {
        console.log('Registro do BD:', {
          data: record.data,
          hora: record.hora,
          tipo: record.tipo
        });
        
        return {
          date: record.data,  // ✅ Data simples "2025-10-20"
          time: record.hora,  // ✅ Hora "19:47:41"  
          type: record.tipo,
          location: record.localizacao
        };
      }),
      total: records.length
    };

    await connection.end();

    res.json(responseData);

  } catch (error) {
    console.error("Erro ao buscar registros:", error);
    if (connection) await connection.end();
    res.status(500).json({ message: "Erro ao buscar registros" });
  }
});

// TODOS OS REGISTROS (para admin - COM MySQL)
router.get("/all", authenticateToken, async (req, res) => {
  let connection;
  try {
    if (req.user.cargo !== 'gerente') {
      return res.status(403).json({ message: "Acesso negado" });
    }

    connection = await mysql.createConnection(dbConfig);
    
    const [records] = await connection.execute(
      `SELECT r.data, r.hora, r.tipo, r.localizacao, u.nome 
       FROM registros_ponto r 
       JOIN usuarios u ON r.usuario_id = u.id 
       ORDER BY r.data DESC, r.hora DESC`
    );

    await connection.end();

    res.json({ 
      records: records.map(record => ({
        data: record.data,
        hora: record.hora,
        tipo: record.tipo,
        localizacao: record.localizacao,
        nome: record.nome
      })),
      total: records.length
    });

  } catch (error) {
    console.error("Erro ao buscar registros:", error);
    if (connection) await connection.end();
    res.status(500).json({ message: "Erro ao buscar registros" });
  }
});

// LOCALIZAÇÃO DA EMPRESA
router.get("/company", (req, res) => {
  res.json({
    latitude: Number(process.env.COMPANY_LAT) || -23.5505,
    longitude: Number(process.env.COMPANY_LNG) || -46.6333,
    radiusMeters: Number(process.env.COMPANY_RADIUS_METERS) || 100,
  });
});

export default router;