import express from "express";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";

const router = express.Router();

// "Banco de dados" em memória
let users = [
  {
    id: 1,
    email: "admin@exemplo.com",
    password: "$2a$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi",
    name: "Administrador",
    role: "admin",
    createdAt: new Date().toISOString()
  }
];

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

// PERFIL DO USUÁRIO LOGADO
router.get("/profile", authenticateToken, (req, res) => {
  try {
    const user = users.find(u => u.id === req.user.id);
    
    if (!user) {
      return res.status(404).json({ message: "Usuário não encontrado" });
    }

    res.json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        createdAt: user.createdAt
      }
    });

  } catch (error) {
    console.error("Erro ao buscar perfil:", error);
    res.status(500).json({ message: "Erro ao buscar perfil" });
  }
});

// ATUALIZAR PERFIL
router.put("/profile", authenticateToken, async (req, res) => {
  try {
    const { name, email, currentPassword, newPassword } = req.body;
    const userIndex = users.findIndex(u => u.id === req.user.id);

    if (userIndex === -1) {
      return res.status(404).json({ message: "Usuário não encontrado" });
    }

    const user = users[userIndex];

    // Verificar se email já existe (para outro usuário)
    if (email && email !== user.email) {
      const emailExists = users.some(u => u.email === email && u.id !== req.user.id);
      if (emailExists) {
        return res.status(400).json({ message: "Email já está em uso" });
      }
      users[userIndex].email = email;
    }

    // Atualizar nome
    if (name) {
      users[userIndex].name = name;
    }

    // Atualizar senha (se fornecida)
    if (currentPassword && newPassword) {
      const validPassword = await bcrypt.compare(currentPassword, user.password);
      if (!validPassword) {
        return res.status(400).json({ message: "Senha atual incorreta" });
      }
      users[userIndex].password = await bcrypt.hash(newPassword, 10);
    }

    // Gerar novo token se email ou nome mudaram
    const newToken = jwt.sign(
      { 
        id: users[userIndex].id, 
        email: users[userIndex].email, 
        name: users[userIndex].name 
      },
      process.env.JWT_SECRET,
      { expiresIn: "24h" }
    );

    res.json({
      message: "Perfil atualizado com sucesso",
      token: newToken,
      user: {
        id: users[userIndex].id,
        email: users[userIndex].email,
        name: users[userIndex].name,
        role: users[userIndex].role
      }
    });

  } catch (error) {
    console.error("Erro ao atualizar perfil:", error);
    res.status(500).json({ message: "Erro ao atualizar perfil" });
  }
});

// LISTAR TODOS USUÁRIOS (apenas admin)
router.get("/", authenticateToken, (req, res) => {
  try {
    // Verificar se é admin (simplificado)
    const user = users.find(u => u.id === req.user.id);
    if (user.role !== 'admin') {
      return res.status(403).json({ message: "Acesso negado" });
    }

    const usersList = users.map(user => ({
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      createdAt: user.createdAt
    }));

    res.json({ 
      users: usersList,
      total: usersList.length
    });

  } catch (error) {
    console.error("Erro ao buscar usuários:", error);
    res.status(500).json({ message: "Erro ao buscar usuários" });
  }
});

export default router;