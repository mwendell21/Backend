import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

// Conexão com MySQL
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
  if (!token) return res.status(401).json({ message: "Token ausente" });

  jwt.verify(token, process.env.JWT_SECRET, (err, user) => {
    if (err) return res.status(403).json({ message: "Token inválido" });
    req.user = user;
    next();
  });
};

// Rotas de Autenticação
app.post("/api/auth/login", async (req, res) => {
  try {
    const { email, password } = req.body;
    
    if (!email || !password) {
      return res.status(400).json({ message: "Email e senha são obrigatórios" });
    }

    const connection = await mysql.createConnection(dbConfig);
    
    // Buscar usuário
    const [users] = await connection.execute(
      "SELECT id, nome, email, senha, cargo FROM usuarios WHERE email = ? AND ativo = TRUE",
      [email]
    );

    if (users.length === 0) {
      await connection.end();
      return res.status(401).json({ message: "Credenciais inválidas" });
    }

    const user = users[0];
    
    // Verificar senha
    const validPassword = await bcrypt.compare(password, user.senha);
    if (!validPassword) {
      await connection.end();
      return res.status(401).json({ message: "Credenciais inválidas" });
    }

    // Gerar token
    const token = jwt.sign(
      { 
        id: user.id, 
        email: user.email, 
        nome: user.nome,
        cargo: user.cargo 
      },
      process.env.JWT_SECRET,
      { expiresIn: "24h" }
    );

    await connection.end();

    res.json({
      message: "Login realizado com sucesso",
      token,
      user: {
        id: user.id,
        nome: user.nome,
        email: user.email,
        cargo: user.cargo
      }
    });

  } catch (error) {
    console.error("Erro no login:", error);
    res.status(500).json({ message: "Erro interno do servidor" });
  }
});

// Rotas de Ponto - ✅ CÓDIGO CORRIGIDO
app.post("/api/attendance/mark", authenticateToken, async (req, res) => {
  let connection;
  try {
    connection = await mysql.createConnection(dbConfig);
    const now = new Date();
    
    // ✅ VALIDAÇÃO COMPLETA - Garante que nenhum campo seja undefined
    const usuario_id = req.user?.id;
    const data = now.toISOString().split('T')[0];
    const hora = now.toTimeString().split(' ')[0];
    const tipo = req.body.type || 'entrada';
    const localizacao = req.body.location || 'Local não informado';
    const latitude = req.body.latitude ? parseFloat(req.body.latitude) : null;
    const longitude = req.body.longitude ? parseFloat(req.body.longitude) : null;

    // ✅ Verificação final - garante que nenhum campo é undefined
    const params = [usuario_id, data, hora, tipo, localizacao, latitude, longitude];
    
    for (let i = 0; i < params.length; i++) {
      if (params[i] === undefined) {
        throw new Error(`Parâmetro ${i} está undefined: ${params[i]}`);
      }
    }

    await connection.execute(
      "INSERT INTO registros_ponto (usuario_id, data, hora, tipo, localizacao, latitude, longitude) VALUES (?, ?, ?, ?, ?, ?, ?)",
      params
    );

    await connection.end();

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
    console.error("Erro ao marcar ponto:", error);
    if (connection) await connection.end();
    res.status(500).json({ message: "Erro ao marcar ponto: " + error.message });
  }
});

// Meus registros
app.get("/api/attendance/me", authenticateToken, async (req, res) => {
  let connection;
  try {
    connection = await mysql.createConnection(dbConfig);
    
    const [records] = await connection.execute(
      "SELECT data, hora, tipo, localizacao FROM registros_ponto WHERE usuario_id = ? ORDER BY data DESC, hora DESC",
      [req.user.id]
    );

    await connection.end();

    res.json({ 
      records: records.map(record => ({
        date: record.data,
        time: record.hora,
        type: record.tipo,
        location: record.localizacao
      }))
    });

  } catch (error) {
    console.error("Erro ao buscar registros:", error);
    if (connection) await connection.end();
    res.status(500).json({ message: "Erro ao buscar registros" });
  }
});

// Todos os registros (apenas gerente)
app.get("/api/attendance/all", authenticateToken, async (req, res) => {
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

    res.json({ records });

  } catch (error) {
    console.error("Erro ao buscar registros:", error);
    if (connection) await connection.end();
    res.status(500).json({ message: "Erro ao buscar registros" });
  }
});

// Perfil do usuário
app.get("/api/users/profile", authenticateToken, async (req, res) => {
  let connection;
  try {
    connection = await mysql.createConnection(dbConfig);
    
    const [users] = await connection.execute(
      "SELECT id, nome, email, cargo FROM usuarios WHERE id = ?",
      [req.user.id]
    );

    if (users.length === 0) {
      await connection.end();
      return res.status(404).json({ message: "Usuário não encontrado" });
    }

    await connection.end();

    res.json({
      user: {
        id: users[0].id,
        nome: users[0].nome,
        email: users[0].email,
        cargo: users[0].cargo
      }
    });

  } catch (error) {
    console.error("Erro ao buscar perfil:", error);
    if (connection) await connection.end();
    res.status(500).json({ message: "Erro ao buscar perfil" });
  }
});

// Localização da empresa
app.get("/api/attendance/company", (req, res) => {
  res.json({
    latitude: Number(process.env.COMPANY_LAT) || -23.5505,
    longitude: Number(process.env.COMPANY_LNG) || -46.6333,
    radiusMeters: Number(process.env.COMPANY_RADIUS_METERS) || 100,
  });
});

// Health check
app.get("/api/health", (req, res) => {
  res.json({ 
    message: "Servidor online", 
    timestamp: new Date().toISOString() 
  });
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => {
  console.log(`🚀 Servidor rodando na porta ${PORT}`);
  console.log(`🏢 Sistema de Ponto com MySQL`);
  console.log(`📍 Empresa: ${process.env.COMPANY_LAT}, ${process.env.COMPANY_LNG}`);
  console.log(`📏 Raio: ${process.env.COMPANY_RADIUS_METERS}m`);
});