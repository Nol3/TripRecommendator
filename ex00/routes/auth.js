const express = require('express');
const passport = require('passport');

const router = express.Router();

router.get('/status', (req, res) => {
    const sessionUser = req.session?.user || req.session?.passport?.user || null;
    res.json({
        authenticated: Boolean(sessionUser),
        user: sessionUser,
    });
});

function logoutHandler(req, res) {
    res.clearCookie('connect.sid');
    res.clearCookie('auth');
    res.clearCookie('userId');

    const finish = () => {
        req.session.destroy((err) => {
            if (err) {
                return res.status(500).json({ error: 'Error al cerrar sesión' });
            }
            res.json({ success: true });
        });
    };

    if (typeof req.logout === 'function') {
        req.logout((logoutErr) => {
            if (logoutErr) console.error('Passport logout error:', logoutErr);
            finish();
        });
    } else {
        finish();
    }
}

router.post('/logout', logoutHandler);
router.get('/logout', logoutHandler); // compatibilidad con enlaces antiguos

router.get('/github', passport.authenticate('github'));

router.get('/github/callback',
    passport.authenticate('github', {
        successRedirect: '/',
        failureRedirect: '/'
    })
);

module.exports = router;
